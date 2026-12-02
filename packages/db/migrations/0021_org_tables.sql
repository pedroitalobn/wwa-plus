-- 0021 · Tabelas da organização (spec 151, fase E6-006): tabelas compartilhadas por agentes, mini apps e pessoas, com dono da estrutura,
-- permissão por time, versões das linhas, exclusão lógica e auditoria de cada mudança. Ficam no workspace e no ambiente (como os agentes).

create table org_tables (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  name text not null check (char_length(name) between 1 and 80),
  -- Colunas: [{"key": "cliente", "label": "Cliente", "type": "text" | "number" | "date" | "boolean"}]; só o dono muda.
  columns jsonb not null check (jsonb_typeof(columns) = 'array' and jsonb_array_length(columns) between 1 and 40),
  owner_user_id uuid not null references users (id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create unique index org_tables_name on org_tables (workspace_id, environment, lower(name)) where archived_at is null;

-- Acesso por time (doc 06 F3): ler ou escrever. O dono da estrutura sempre pode tudo.
create table org_table_grants (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  table_id uuid not null,
  team_id uuid not null,
  access text not null check (access in ('read', 'write')),
  created_at timestamptz not null default now(),
  unique (table_id, team_id),
  foreign key (table_id, organization_id) references org_tables (id, organization_id) on delete cascade,
  foreign key (team_id, organization_id) references teams (id, organization_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table org_table_rows (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  table_id uuid not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  version int not null default 1 check (version >= 1),
  created_by_kind text not null check (created_by_kind in ('person', 'agent')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (table_id, organization_id) references org_tables (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index org_table_rows_by_table on org_table_rows (table_id, created_at) where deleted_at is null;

-- Cada versão de cada linha (a primeira é a inserção; a exclusão lógica também vira versão).
create table org_table_row_versions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  row_id uuid not null,
  version int not null,
  data jsonb not null,
  deleted boolean not null default false,
  changed_by_kind text not null check (changed_by_kind in ('person', 'agent')),
  changed_by uuid not null,
  changed_at timestamptz not null default now(),
  unique (row_id, version),
  foreign key (row_id, organization_id) references org_table_rows (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table org_tables enable row level security;
alter table org_tables force row level security;
create policy org_tables_tenant on org_tables for all
  using (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  )
  with check (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  );
create policy org_tables_owner on org_tables for all to wwa_owner using (true) with check (true);

alter table org_table_grants enable row level security;
alter table org_table_grants force row level security;
create policy org_table_grants_tenant on org_table_grants for all
  using (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  )
  with check (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  );
create policy org_table_grants_owner on org_table_grants for all to wwa_owner using (true) with check (true);

alter table org_table_rows enable row level security;
alter table org_table_rows force row level security;
create policy org_table_rows_tenant on org_table_rows for all
  using (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  )
  with check (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  );
create policy org_table_rows_owner on org_table_rows for all to wwa_owner using (true) with check (true);

alter table org_table_row_versions enable row level security;
alter table org_table_row_versions force row level security;
create policy org_table_row_versions_tenant on org_table_row_versions for all
  using (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  )
  with check (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  );
create policy org_table_row_versions_owner on org_table_row_versions for all to wwa_owner using (true) with check (true);

grant select, insert, update on org_tables to wwa_app;
grant select, insert, update, delete on org_table_grants to wwa_app;
grant select, insert, update on org_table_rows to wwa_app;
grant select, insert on org_table_row_versions to wwa_app;
grant select on org_tables, org_table_grants, team_memberships to wwa_owner;
grant select, insert on org_table_rows, org_table_row_versions to wwa_owner;

-- O agente insere pela execução que está rodando (aluguel e fencing, como na delegação): a tabela é achada pelo nome no workspace e
-- ambiente; o agente precisa estar num time com acesso de escrita; só entram colunas que existem, com o tipo certo. Devolve
--  {"status": "ok", "rowId": ...} ou {"status": "not_found" | "forbidden" | "invalid", "field": ...}.
create function wwa_run_table_insert(run uuid, token bigint, table_name text, vals jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  t org_tables%rowtype;
  member uuid;
  k text;
  v jsonb;
  col jsonb;
  row_id uuid;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  select * into t from org_tables
   where workspace_id = r.workspace_id and environment = r.environment and archived_at is null
     and lower(name) = lower(trim(table_name));
  if t.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select a.member_id into member from agents a where a.id = r.agent_id;
  if member is null or not exists (
    select 1 from org_table_grants g join team_memberships m on m.team_id = g.team_id
     where g.table_id = t.id and g.access = 'write' and m.member_id = member
  ) then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if jsonb_typeof(vals) <> 'object' or vals = '{}'::jsonb then
    return jsonb_build_object('status', 'invalid', 'field', 'values');
  end if;
  for k, v in select * from jsonb_each(vals) loop
    select c into col from jsonb_array_elements(t.columns) c where c ->> 'key' = k;
    if col is null
       or (col ->> 'type' = 'number' and jsonb_typeof(v) <> 'number')
       or (col ->> 'type' = 'boolean' and jsonb_typeof(v) <> 'boolean')
       or (col ->> 'type' in ('text', 'date') and jsonb_typeof(v) <> 'string') then
      return jsonb_build_object('status', 'invalid', 'field', k);
    end if;
  end loop;
  insert into org_table_rows (partner_id, enterprise_id, organization_id, workspace_id, environment, table_id, data, created_by_kind,
                              created_by)
  values (t.partner_id, t.enterprise_id, t.organization_id, t.workspace_id, t.environment, t.id, vals, 'agent', r.agent_id)
  returning id into row_id;
  insert into org_table_row_versions (partner_id, enterprise_id, organization_id, workspace_id, environment, row_id, version, data,
                                      changed_by_kind, changed_by)
  values (t.partner_id, t.enterprise_id, t.organization_id, t.workspace_id, t.environment, row_id, 1, vals, 'agent', r.agent_id);
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (t.partner_id, t.enterprise_id, t.organization_id, t.workspace_id, t.environment, r.agent_id, 'agent', 'table.row_inserted',
          'org_table', t.id, jsonb_build_object('rowId', row_id, 'runId', r.id, 'values', vals));
  return jsonb_build_object('status', 'ok', 'rowId', row_id);
end
$$;
alter function wwa_run_table_insert(uuid, bigint, text, jsonb) owner to wwa_owner;
grant execute on function wwa_run_table_insert(uuid, bigint, text, jsonb) to wwa_app;
