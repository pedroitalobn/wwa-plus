-- 0031 · Times de modelos, chaves de fornecedor e apps por agente (specs 131 e 138, fases E2-002, E2-003 e E5-002).
-- agents.model guarda um modelo exato (fornecedor/modelo) ou um time (team/default, team/economy, team/balanced, team/quality); a execução
-- recebe team/default já trocado pelo padrão do workspace. A chave do fornecedor fica lacrada pelo cofre e só sai para o trabalhador com o
-- aluguel da execução. Remover a conexão apaga a chave e mantém a linha.

alter table agents add column work text
  check (work in ('service', 'sales', 'content', 'analysis', 'documents', 'code', 'operations'));
alter table agents add column autonomy text not null default 'undoable'
  check (autonomy in ('read_only', 'ask', 'undoable'));

alter table agent_defaults add column model_team text not null default 'balanced'
  check (model_team in ('economy', 'balanced', 'quality'));

create table model_connections (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  vendor text not null check (vendor ~ '^[a-z0-9_-]{1,40}$'),
  key_sealed text check (key_sealed ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  key_hint text not null check (char_length(key_hint) <= 8),
  models jsonb not null default '[]'::jsonb,
  checked_at timestamptz not null default now(),
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((deleted_at is null) = (key_sealed is not null)),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create unique index model_connections_active on model_connections (workspace_id, environment, vendor) where deleted_at is null;

create table agent_connections (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null references agents (id),
  connection_id uuid not null,
  enabled boolean not null default true,
  created_by uuid not null references users (id),
  updated_at timestamptz not null default now(),
  unique (agent_id, connection_id),
  foreign key (connection_id, workspace_id) references mcp_connections (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table model_connections enable row level security;
alter table model_connections force row level security;
create policy model_connections_tenant on model_connections for all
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
create policy model_connections_owner on model_connections for all to wwa_owner using (true) with check (true);
grant select, insert, update on model_connections to wwa_app;
grant select on model_connections to wwa_owner;

alter table agent_connections enable row level security;
alter table agent_connections force row level security;
create policy agent_connections_tenant on agent_connections for all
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
create policy agent_connections_owner on agent_connections for all to wwa_owner using (true) with check (true);
grant select, insert, update on agent_connections to wwa_app;
grant select on agent_connections to wwa_owner;
grant select on mcp_tools to wwa_owner;
create policy mcp_tools_resources on mcp_tools for all to wwa_owner using (true) with check (true);

-- Pegar a execução: igual à 0025, com o time padrão resolvido e o que a curadoria e a autonomia precisam saber do agente.
drop function wwa_run_claim(text, integer);
create function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint, done_when jsonb,
  history jsonb, requester_chain jsonb,
  partner_id uuid, enterprise_id uuid, organization_id uuid, workspace_id uuid, environment environment, created_by uuid,
  agent_id uuid, area text, work text, autonomy text
)
language sql volatile security definer set search_path = public
as $$
  with next as (
    select r.id from agent_runs r
      join agents a on a.id = r.agent_id
     where not r.cancel_requested
       and (r.status = 'queued' or (r.status = 'running' and r.lease_expires_at < now()))
       and (select count(*) from agent_runs x
             where x.agent_id = r.agent_id and x.status = 'running' and x.lease_expires_at >= now()) < a.max_concurrency
     order by (select count(*) from agent_runs y
                where y.organization_id = r.organization_id and y.status = 'running' and y.lease_expires_at >= now()),
              r.created_at
     limit 1
     for update of r skip locked
  )
  update agent_runs r
     set status = 'running',
         lease_token = r.lease_token + 1,
         lease_expires_at = now() + make_interval(secs => least(greatest(lease_seconds, 5), 300)),
         worker = left(worker_name, 120),
         claims = r.claims + 1,
         started_at = coalesce(r.started_at, now())
    from next, agents a
   where r.id = next.id and a.id = r.agent_id
  returning r.id, r.lease_token,
            case when a.model = 'team/default'
                 then 'team/' || coalesce((select d.model_team from agent_defaults d
                                            where d.workspace_id = r.workspace_id and d.environment = r.environment), 'balanced')
                 else a.model end,
            a.instructions || coalesce((select string_agg(E'\n\n## Skill: ' || s.name || E'\n' || s.instructions, '' order by s.name)
                                          from agent_skills k join skills s on s.id = k.skill_id
                                         where k.agent_id = a.id and k.enabled and s.status = 'ready' and s.deleted_at is null), ''),
            r.input, r.max_steps, r.budget_micros, r.done_when,
            coalesce((select jsonb_agg(jsonb_build_object('input', h.input, 'output', h.output) order by h.at)
                        from (select * from (
                                select p.input, p.output, p.created_at as at from agent_runs p
                                 where p.conversation_id = r.conversation_id and p.id <> r.id and p.created_at < r.created_at
                                   and p.status = 'completed'
                                union all
                                select case when m.kind = 'inbound' then m.body end,
                                       case when m.kind = 'reply' then '[pessoa] ' || m.body end,
                                       m.created_at
                                  from conversation_messages m
                                 where m.conversation_id = r.conversation_id and m.status in ('held', 'sent')
                                   and m.created_at < r.created_at
                              ) all_turns order by at desc limit 40) h), '[]'::jsonb),
            r.requester_chain,
            r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.created_by,
            a.id, a.area, a.work, a.autonomy
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

-- O que a execução pode usar: chaves de modelo do workspace e apps liberados para o agente (só conexões do workspace, ativas, e
-- ferramentas fora da quarentena). Exige o aluguel; os segredos saem lacrados.
create function wwa_run_resources(run uuid, token bigint)
returns table (kind text, data jsonb)
language plpgsql stable security definer set search_path = public
as $$
begin
  if wwa_run_check(run, token) <> 'ok' then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return query
    select 'model'::text, jsonb_build_object('vendor', m.vendor, 'keySealed', m.key_sealed, 'models', m.models)
      from agent_runs r
      join model_connections m on m.workspace_id = r.workspace_id and m.environment = r.environment and m.deleted_at is null
     where r.id = run
    union all
    select 'app'::text, jsonb_build_object(
             'connectionId', c.id, 'name', c.name, 'url', c.url, 'authSealed', c.auth_sealed,
             'tools', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'definition', t.definition, 'undo', t.undo) order by t.name)
                                  from mcp_tools t where t.connection_id = c.id and t.status = 'active'), '[]'::jsonb))
      from agent_runs r
      join agent_connections k on k.agent_id = r.agent_id and k.enabled
      join mcp_connections c on c.id = k.connection_id and c.workspace_id = r.workspace_id and c.environment = r.environment
     where r.id = run and c.status = 'active' and c.scope = 'workspace';
end
$$;
alter function wwa_run_resources(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_resources(uuid, bigint) to wwa_app;

-- Token do app renovado durante a execução: só grava em conexão liberada para o agente dela.
create function wwa_run_connection_auth(run uuid, token bigint, connection uuid, sealed text) returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  if wwa_run_check(run, token) <> 'ok' then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  update mcp_connections c set auth_sealed = sealed
    from agent_runs r, agent_connections k
   where r.id = run and k.agent_id = r.agent_id and k.enabled and k.connection_id = connection
     and c.id = connection and c.workspace_id = r.workspace_id and c.environment = r.environment and c.status = 'active';
  return found;
end
$$;
alter function wwa_run_connection_auth(uuid, bigint, uuid, text) owner to wwa_owner;
grant execute on function wwa_run_connection_auth(uuid, bigint, uuid, text) to wwa_app;
