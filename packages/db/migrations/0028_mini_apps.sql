-- 0028 · Mini apps (specs 122 e 123, fase E6-002): ferramentas interativas escritas por agentes, com capacidades declaradas no manifesto
-- e aprovadas por uma pessoa, um banco próprio por app, e a publicação fora da empresa por link com validade, que só vale depois de uma
-- pessoa aprovar, com a checagem de dados sensíveis guardada no pedido.

create table mini_apps (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null references agents (id),
  run_id uuid references agent_runs (id),
  title text not null check (char_length(title) between 1 and 200),
  current_version integer not null default 1 check (current_version >= 1),
  -- Capacidades aprovadas (null: ainda não aprovadas). Versão nova com outro manifesto pede nova aprovação.
  approved_capabilities text[],
  approved_by uuid references users (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index mini_apps_by_workspace on mini_apps (workspace_id, environment, updated_at desc) where deleted_at is null;

create table mini_app_versions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  app_id uuid not null,
  version integer not null check (version >= 1),
  source text not null check (char_length(source) between 1 and 100000),
  capabilities text[] not null default '{}',
  run_id uuid references agent_runs (id),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (app_id, version),
  foreign key (app_id, organization_id) references mini_apps (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

-- Banco próprio do app (capacidade `banco`): registros de pessoas da empresa ou de visitantes de uma publicação.
create table mini_app_records (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  app_id uuid not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 10000),
  created_by uuid references users (id),
  publication_id uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((created_by is null) <> (publication_id is null)),
  foreign key (app_id, organization_id) references mini_apps (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index mini_app_records_by_app on mini_app_records (app_id, created_at) where deleted_at is null;

create table mini_app_publications (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  app_id uuid not null,
  version integer not null,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{32,64}$'),
  expires_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected', 'revoked')),
  requested_by uuid not null references users (id),
  decided_by uuid references users (id),
  decided_at timestamptz,
  findings jsonb not null default '[]',
  created_at timestamptz not null default now(),
  foreign key (app_id, organization_id) references mini_apps (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
alter table mini_app_records add foreign key (publication_id) references mini_app_publications (id);

alter table mini_apps enable row level security;
alter table mini_apps force row level security;
create policy mini_apps_tenant on mini_apps for all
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
create policy mini_apps_owner on mini_apps for all to wwa_owner using (true) with check (true);

alter table mini_app_versions enable row level security;
alter table mini_app_versions force row level security;
create policy mini_app_versions_tenant on mini_app_versions for all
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
create policy mini_app_versions_owner on mini_app_versions for all to wwa_owner using (true) with check (true);

alter table mini_app_records enable row level security;
alter table mini_app_records force row level security;
create policy mini_app_records_tenant on mini_app_records for all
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
create policy mini_app_records_owner on mini_app_records for all to wwa_owner using (true) with check (true);

alter table mini_app_publications enable row level security;
alter table mini_app_publications force row level security;
create policy mini_app_publications_tenant on mini_app_publications for all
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
create policy mini_app_publications_owner on mini_app_publications for all to wwa_owner using (true) with check (true);

grant select on mini_apps, mini_app_versions, mini_app_records, mini_app_publications to wwa_app;
grant update (approved_capabilities, approved_by, approved_at, updated_at) on mini_apps to wwa_app;
grant insert on mini_app_records, mini_app_publications to wwa_app;
grant update (status, decided_by, decided_at) on mini_app_publications to wwa_app;
grant select, insert, update on mini_apps to wwa_owner;
grant select, insert on mini_app_versions, mini_app_records to wwa_owner;
grant select on mini_app_publications to wwa_owner;

-- O agente escreve pela execução que está rodando (aluguel e fencing): sem `app`, cria o mini app (versão 1); com `app`, grava a próxima
-- versão. As verificações (manifesto, sem rede) rodam antes, no núcleo. Manifesto diferente do aprovado tira a aprovação.
create function wwa_run_app_write(run uuid, token bigint, app uuid, app_title text, body text, caps text[], change_note text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  a mini_apps%rowtype;
  next_version integer;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if char_length(coalesce(body, '')) not between 1 and 100000 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if app is null then
    if char_length(coalesce(trim(app_title), '')) not between 1 and 200 then
      return jsonb_build_object('status', 'invalid');
    end if;
    insert into mini_apps (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, run_id, title)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, r.id, trim(app_title))
    returning * into a;
    next_version := 1;
  else
    select * into a from mini_apps
     where id = app and workspace_id = r.workspace_id and environment = r.environment and deleted_at is null
     for update;
    if a.id is null then
      return jsonb_build_object('status', 'not_found');
    end if;
    next_version := a.current_version + 1;
    update mini_apps
       set current_version = next_version, updated_at = now(),
           approved_capabilities = case
             when approved_capabilities is not null
              and (select coalesce(array_agg(c order by c), '{}') from unnest(approved_capabilities) c)
                = (select coalesce(array_agg(c order by c), '{}') from unnest(caps) c)
             then approved_capabilities end
     where id = a.id;
  end if;
  insert into mini_app_versions (partner_id, enterprise_id, organization_id, workspace_id, environment, app_id, version, source,
                                 capabilities, run_id, note)
  values (a.partner_id, a.enterprise_id, a.organization_id, a.workspace_id, a.environment, a.id, next_version, body,
          coalesce(caps, '{}'), r.id, left(change_note, 500));
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (a.partner_id, a.enterprise_id, a.organization_id, a.workspace_id, a.environment, r.agent_id, 'agent',
          'mini_app.version_created', 'mini_app', a.id, jsonb_build_object('version', next_version, 'runId', r.id));
  return jsonb_build_object('status', 'ok', 'appId', a.id, 'version', next_version);
end
$$;
alter function wwa_run_app_write(uuid, bigint, uuid, text, text, text[], text) owner to wwa_owner;
grant execute on function wwa_run_app_write(uuid, bigint, uuid, text, text, text[], text) to wwa_app;

-- Visitante de fora (spec 123): abre só o app de uma publicação ativa e dentro da validade, na versão publicada, e com as capacidades de
-- visitante. Nunca vê a plataforma nem os registros de outras pessoas.
create function wwa_public_app_open(tok text) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  p mini_app_publications%rowtype;
  a mini_apps%rowtype;
  v mini_app_versions%rowtype;
begin
  select * into p from mini_app_publications where token = tok and status = 'active' and expires_at > now();
  if p.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into a from mini_apps where id = p.app_id and deleted_at is null;
  select * into v from mini_app_versions where app_id = p.app_id and version = p.version;
  if a.id is null or v.id is null or a.approved_capabilities is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  return jsonb_build_object('status', 'ok', 'title', a.title, 'source', v.source, 'capabilities', to_jsonb(v.capabilities),
                            'expiresAt', p.expires_at);
end
$$;
alter function wwa_public_app_open(text) owner to wwa_owner;
grant execute on function wwa_public_app_open(text) to wwa_app;

create function wwa_public_app_submit(tok text, payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  p mini_app_publications%rowtype;
  v mini_app_versions%rowtype;
  rec uuid;
begin
  select * into p from mini_app_publications where token = tok and status = 'active' and expires_at > now();
  if p.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into v from mini_app_versions where app_id = p.app_id and version = p.version;
  if v.id is null or not ('banco' = any (v.capabilities)) then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' or octet_length(payload::text) > 10000 then
    return jsonb_build_object('status', 'invalid');
  end if;
  insert into mini_app_records (partner_id, enterprise_id, organization_id, workspace_id, environment, app_id, data, publication_id)
  values (p.partner_id, p.enterprise_id, p.organization_id, p.workspace_id, p.environment, p.app_id, payload, p.id)
  returning id into rec;
  return jsonb_build_object('status', 'ok', 'id', rec);
end
$$;
alter function wwa_public_app_submit(text, jsonb) owner to wwa_owner;
grant execute on function wwa_public_app_submit(text, jsonb) to wwa_app;
