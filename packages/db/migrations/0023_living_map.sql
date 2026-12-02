-- 0023 · Mapa Vivo básico (spec 100, fase E6-008): entidades da empresa, o que se sabe delas e como se ligam, sempre com recibo.
-- Pessoas afirmam direto; agentes propõem pela execução e uma pessoa aceita ou recusa. A lente Trabalho vem das execuções.

create table map_entities (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  kind text not null check (kind in ('cliente', 'produto', 'contrato', 'processo', 'pessoa')),
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create unique index map_entities_name on map_entities (workspace_id, environment, kind, lower(name));

create table map_facts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  entity_id uuid not null,
  text text not null check (char_length(text) between 1 and 500),
  status text not null default 'accepted' check (status in ('accepted', 'proposed', 'rejected')),
  -- Recibo: quem afirmou (pessoa ou agente) e, para agente, a execução em que propôs.
  source_kind text not null check (source_kind in ('person', 'agent')),
  source_id uuid not null,
  run_id uuid references agent_runs (id),
  decided_by uuid references users (id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (entity_id, organization_id) references map_entities (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table map_links (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  from_id uuid not null,
  to_id uuid not null,
  relation text not null check (char_length(relation) between 1 and 80),
  status text not null default 'accepted' check (status in ('accepted', 'proposed', 'rejected')),
  -- Recibo: quem afirmou (pessoa ou agente) e, para agente, a execução em que propôs.
  source_kind text not null check (source_kind in ('person', 'agent')),
  source_id uuid not null,
  run_id uuid references agent_runs (id),
  decided_by uuid references users (id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (from_id <> to_id),
  unique (from_id, to_id, relation),
  foreign key (from_id, organization_id) references map_entities (id, organization_id),
  foreign key (to_id, organization_id) references map_entities (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table map_entities enable row level security;
alter table map_entities force row level security;
create policy map_entities_tenant on map_entities for all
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
create policy map_entities_owner on map_entities for all to wwa_owner using (true) with check (true);

alter table map_facts enable row level security;
alter table map_facts force row level security;
create policy map_facts_tenant on map_facts for all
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
create policy map_facts_owner on map_facts for all to wwa_owner using (true) with check (true);

alter table map_links enable row level security;
alter table map_links force row level security;
create policy map_links_tenant on map_links for all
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
create policy map_links_owner on map_links for all to wwa_owner using (true) with check (true);

grant select, insert on map_entities to wwa_app;
grant select, insert, update on map_facts, map_links to wwa_app;
grant select, insert on map_entities, map_facts, map_links to wwa_owner;

-- O agente propõe pela execução que está rodando (aluguel e fencing): a entidade (e o alvo da ligação) é criada se não existe; o fato
-- e a ligação entram como propostas com a execução como recibo, até uma pessoa aceitar.
create function wwa_run_map_propose(run uuid, token bigint, entity_kind text, entity_name text, fact text, relation text,
                                    target_kind text, target_name text) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  entity uuid;
  target uuid;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if entity_kind not in ('cliente', 'produto', 'contrato', 'processo', 'pessoa') or char_length(trim(entity_name)) not between 1 and 120
     or (target_kind is not null and target_kind not in ('cliente', 'produto', 'contrato', 'processo', 'pessoa')) then
    return jsonb_build_object('status', 'invalid');
  end if;
  insert into map_entities (partner_id, enterprise_id, organization_id, workspace_id, environment, kind, name)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity_kind, trim(entity_name))
  on conflict do nothing;
  select id into entity from map_entities
   where workspace_id = r.workspace_id and environment = r.environment and kind = entity_kind and lower(name) = lower(trim(entity_name));
  if fact is not null and char_length(trim(fact)) between 1 and 500 then
    insert into map_facts (partner_id, enterprise_id, organization_id, workspace_id, environment, entity_id, text, status, source_kind,
                           source_id, run_id)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity, trim(fact), 'proposed', 'agent',
            r.agent_id, r.id);
  end if;
  if relation is not null and target_kind is not null and char_length(trim(coalesce(target_name, ''))) between 1 and 120 then
    insert into map_entities (partner_id, enterprise_id, organization_id, workspace_id, environment, kind, name)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, target_kind, trim(target_name))
    on conflict do nothing;
    select id into target from map_entities
     where workspace_id = r.workspace_id and environment = r.environment and kind = target_kind
       and lower(name) = lower(trim(target_name));
    if target <> entity then
      insert into map_links (partner_id, enterprise_id, organization_id, workspace_id, environment, from_id, to_id, relation, status,
                             source_kind, source_id, run_id)
      values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity, target,
              left(trim(relation), 80), 'proposed', 'agent', r.agent_id, r.id)
      on conflict do nothing;
    end if;
  end if;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'map.proposed',
          'map_entity', entity, jsonb_build_object('runId', r.id));
  return jsonb_build_object('status', 'ok', 'entityId', entity);
end
$$;
alter function wwa_run_map_propose(uuid, bigint, text, text, text, text, text, text) owner to wwa_owner;
grant execute on function wwa_run_map_propose(uuid, bigint, text, text, text, text, text, text) to wwa_app;
