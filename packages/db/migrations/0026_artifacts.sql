-- 0026 · Artefatos de tipo (spec 121, fase E5-005): documento, relatório e apresentação que os agentes escrevem, com versões (quem
-- mudou e por quê), comentários por trecho que voltam ao agente e a exportação para formatos de escritório.

create table artifacts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null references agents (id),
  run_id uuid references agent_runs (id),
  kind text not null check (kind in ('documento', 'relatorio', 'apresentacao')),
  title text not null check (char_length(title) between 1 and 200),
  current_version integer not null default 1 check (current_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index artifacts_by_workspace on artifacts (workspace_id, environment, updated_at desc) where deleted_at is null;

create table artifact_versions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  artifact_id uuid not null,
  version integer not null check (version >= 1),
  content text not null check (char_length(content) between 1 and 200000),
  author_kind text not null check (author_kind in ('agent', 'person')),
  author_id uuid not null,
  run_id uuid references agent_runs (id),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (artifact_id, version),
  foreign key (artifact_id, organization_id) references artifacts (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table artifact_comments (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  artifact_id uuid not null,
  version integer not null,
  excerpt text not null check (char_length(excerpt) between 1 and 1000),
  body text not null check (char_length(body) between 1 and 2000),
  created_by uuid not null references users (id),
  status text not null default 'open' check (status in ('open', 'applied')),
  applied_version integer,
  run_id uuid references agent_runs (id),
  created_at timestamptz not null default now(),
  foreign key (artifact_id, organization_id) references artifacts (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table artifacts enable row level security;
alter table artifacts force row level security;
create policy artifacts_tenant on artifacts for all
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
create policy artifacts_owner on artifacts for all to wwa_owner using (true) with check (true);

alter table artifact_versions enable row level security;
alter table artifact_versions force row level security;
create policy artifact_versions_tenant on artifact_versions for all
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
create policy artifact_versions_owner on artifact_versions for all to wwa_owner using (true) with check (true);

alter table artifact_comments enable row level security;
alter table artifact_comments force row level security;
create policy artifact_comments_tenant on artifact_comments for all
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
create policy artifact_comments_owner on artifact_comments for all to wwa_owner using (true) with check (true);

grant select on artifacts, artifact_versions to wwa_app;
grant select, insert, update (run_id) on artifact_comments to wwa_app;
grant select, insert, update on artifacts, artifact_comments to wwa_owner;
grant select, insert on artifact_versions to wwa_owner;

-- O agente escreve pela execução que está rodando (aluguel e fencing): sem `artifact`, cria o artefato (versão 1); com `artifact`, grava a
-- próxima versão. Comentários ligados a esta execução ficam aplicados nesta versão. Devolve {"artifactId", "version"} ou {"status": "not_found"}.
create function wwa_run_artifact_write(run uuid, token bigint, artifact uuid, artifact_kind text, artifact_title text,
                                       body text, change_note text) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  a artifacts%rowtype;
  next_version integer;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if char_length(coalesce(body, '')) not between 1 and 200000 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if artifact is null then
    if artifact_kind not in ('documento', 'relatorio', 'apresentacao') or char_length(coalesce(trim(artifact_title), '')) not between 1 and 200 then
      return jsonb_build_object('status', 'invalid');
    end if;
    insert into artifacts (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, run_id, kind, title)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, r.id, artifact_kind,
            trim(artifact_title))
    returning * into a;
    next_version := 1;
  else
    select * into a from artifacts
     where id = artifact and workspace_id = r.workspace_id and environment = r.environment and deleted_at is null
     for update;
    if a.id is null then
      return jsonb_build_object('status', 'not_found');
    end if;
    next_version := a.current_version + 1;
    update artifacts set current_version = next_version, updated_at = now() where id = a.id;
  end if;
  insert into artifact_versions (partner_id, enterprise_id, organization_id, workspace_id, environment, artifact_id, version, content,
                                 author_kind, author_id, run_id, note)
  values (a.partner_id, a.enterprise_id, a.organization_id, a.workspace_id, a.environment, a.id, next_version, body, 'agent',
          r.agent_id, r.id, left(change_note, 500));
  update artifact_comments set status = 'applied', applied_version = next_version
   where artifact_id = a.id and run_id = r.id and status = 'open';
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (a.partner_id, a.enterprise_id, a.organization_id, a.workspace_id, a.environment, r.agent_id, 'agent',
          'artifact.version_created', 'artifact', a.id, jsonb_build_object('version', next_version, 'runId', r.id));
  return jsonb_build_object('status', 'ok', 'artifactId', a.id, 'version', next_version);
end
$$;
alter function wwa_run_artifact_write(uuid, bigint, uuid, text, text, text, text) owner to wwa_owner;
grant execute on function wwa_run_artifact_write(uuid, bigint, uuid, text, text, text, text) to wwa_app;
