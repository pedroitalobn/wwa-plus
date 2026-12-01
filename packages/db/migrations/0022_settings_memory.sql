-- 0022 · Padrões dos agentes e memória (spec 147, fase E6-007).
-- Padrões: o que todo agente novo do workspace e ambiente segue (área) e o que os agentes "no padrão" acompanham (orçamento por tarefa).
-- Memória: o que cada agente guardou, com quem guardou (agente ou pessoa); edição por pessoas e o "esquecer" ficam na auditoria.

create table agent_defaults (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  area text not null default 'atendimento' check (area in ('chefe', 'atendimento', 'vendas', 'comercial', 'financas', 'inteligencia', 'marketing', 'logistica', 'rh', 'juridico', 'ti', 'compras', 'administrativo', 'sucesso', 'producao', 'contabil', 'projetos', 'qualidade')),
  run_budget_micros bigint check (run_budget_micros between 1 and 1000000000),
  updated_by uuid not null references users (id),
  updated_at timestamptz not null default now(),
  unique (workspace_id, environment),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

-- Orçamento próprio do agente; nulo = segue o padrão do workspace.
alter table agents add column run_budget_micros bigint check (run_budget_micros between 1 and 1000000000);

create table agent_memories (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null references agents (id),
  content text not null check (char_length(content) between 1 and 2000),
  source text not null check (source in ('agent', 'person')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index agent_memories_by_agent on agent_memories (agent_id, created_at desc) where deleted_at is null;

alter table agent_defaults enable row level security;
alter table agent_defaults force row level security;
create policy agent_defaults_tenant on agent_defaults for all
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
create policy agent_defaults_owner on agent_defaults for all to wwa_owner using (true) with check (true);

alter table agent_memories enable row level security;
alter table agent_memories force row level security;
create policy agent_memories_tenant on agent_memories for all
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
create policy agent_memories_owner on agent_memories for all to wwa_owner using (true) with check (true);

grant select, insert, update on agent_defaults to wwa_app;
grant select, insert, update on agent_memories to wwa_app;
grant select, insert on agent_memories to wwa_owner;

-- O agente guarda uma memória pela execução que está rodando (aluguel e fencing, como na delegação), com auditoria.
create function wwa_run_remember(run uuid, token bigint, memory text) returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  saved uuid;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  insert into agent_memories (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, content, source,
                              created_by)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, left(trim(memory), 2000),
          'agent', r.agent_id)
  returning id into saved;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'memory.saved',
          'agent_memory', saved, jsonb_build_object('agentId', r.agent_id, 'runId', r.id));
  return saved;
end
$$;
alter function wwa_run_remember(uuid, bigint, text) owner to wwa_owner;
grant execute on function wwa_run_remember(uuid, bigint, text) to wwa_app;
