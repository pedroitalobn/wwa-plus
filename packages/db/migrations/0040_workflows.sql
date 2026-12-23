-- 0040 · Workflows descritos em uma frase (spec 139, fase E6-001). A definição é versionada; cada vez que o workflow roda guarda a definição que
-- valia, e cada passo é uma execução comum de agente. O próximo passo sai do que já terminou: retomar é ler de novo.

create table workflows (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  name text not null check (char_length(name) between 1 and 120),
  version integer not null default 1 check (version >= 1),
  -- A versão que começa sozinha ou à mão; vazia = desligado. Só ativa a que foi simulada até o fim.
  active_version integer check (active_version between 1 and version),
  simulated_version integer check (simulated_version between 1 and version),
  next_run_at timestamptz,
  -- SHA-256 do segredo do endereço que outro sistema chama.
  event_hash text unique check (event_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references users (id),
  activated_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (active_version is null or activated_by is not null),
  check (next_run_at is null or active_version is not null),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index workflows_list on workflows (workspace_id, environment, created_at desc) where deleted_at is null;
create index workflows_due on workflows (next_run_at) where next_run_at is not null and deleted_at is null;

create table workflow_versions (
  workflow_id uuid not null references workflows (id),
  version integer not null check (version >= 1),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  name text not null check (char_length(name) between 1 and 120),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  primary key (workflow_id, version),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table workflow_runs (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  workflow_id uuid not null references workflows (id),
  version integer not null,
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  -- O que chegou para esta vez (o pedido, o lead). É dado de fora, nunca ordem.
  data text not null default '' check (char_length(data) <= 20000),
  started_by text not null check (started_by in ('manual', 'schedule', 'event')),
  status text not null default 'running' check (status in ('running', 'completed', 'stopped', 'canceled')),
  output text,
  stop jsonb check (jsonb_typeof(stop) = 'object'),
  dedup text check (char_length(dedup) between 1 and 200),
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check ((status = 'stopped') = (stop is not null)),
  check ((status = 'running') = (finished_at is null)),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index workflow_runs_list on workflow_runs (workflow_id, created_at desc);
create index workflow_runs_open on workflow_runs (created_at) where status = 'running';
create unique index workflow_runs_dedup on workflow_runs (workflow_id, dedup) where dedup is not null;

alter table agent_runs
  add column workflow_run_id uuid references workflow_runs (id),
  add column workflow_step text,
  add constraint agent_runs_workflow check ((workflow_run_id is null) = (workflow_step is null));
-- Um passo só roda uma vez em cada vez do workflow.
create unique index agent_runs_workflow_once on agent_runs (workflow_run_id, workflow_step) where workflow_run_id is not null;

alter table workflows enable row level security;
alter table workflows force row level security;
create policy workflows_tenant on workflows for all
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
create policy workflows_owner on workflows for all to wwa_owner using (true) with check (true);

alter table workflow_versions enable row level security;
alter table workflow_versions force row level security;
create policy workflow_versions_tenant on workflow_versions for all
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
create policy workflow_versions_owner on workflow_versions for all to wwa_owner using (true) with check (true);

alter table workflow_runs enable row level security;
alter table workflow_runs force row level security;
create policy workflow_runs_tenant on workflow_runs for all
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
create policy workflow_runs_owner on workflow_runs for all to wwa_owner using (true) with check (true);

grant select, insert, update on workflows, workflow_runs to wwa_app, wwa_owner;
grant select, insert on workflow_versions to wwa_app, wwa_owner;

-- Começa uma vez da versão ativa em nome de quem ativou. Uso interno das duas funções seguintes.
create function wwa_workflow_begin(w workflows, how text, input text, key text) returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  started uuid;
begin
  -- Quem ativou saiu da organização: nada começa em nome dela.
  if w.active_version is null or w.deleted_at is not null or not exists (
    select 1 from organization_members m where m.organization_id = w.organization_id and m.user_id = w.activated_by) then
    return null;
  end if;
  insert into workflow_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, workflow_id, version, definition, data,
                             started_by, dedup, created_by)
  select w.partner_id, w.enterprise_id, w.organization_id, w.workspace_id, w.environment, w.id, v.version, v.definition,
         left(input, 20000), how, key, w.activated_by
    from workflow_versions v where v.workflow_id = w.id and v.version = w.active_version
  on conflict do nothing
  returning id into started;
  if started is not null then
    insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                           target_type, target_id, data)
    values (w.partner_id, w.enterprise_id, w.organization_id, w.workspace_id, w.environment, w.activated_by, 'person', 'workflow.started',
            'workflow', w.id, jsonb_build_object('workflowRunId', started, 'by', how));
  end if;
  return started;
end
$$;
alter function wwa_workflow_begin(workflows, text, text, text) owner to wwa_owner;
revoke all on function wwa_workflow_begin(workflows, text, text, text) from public;

-- Workflows com horário vencido, com o horário da versão ativa: a próxima vez no fuso é calculada pelo trabalhador.
create function wwa_workflows_due(lim integer) returns table (id uuid, schedule jsonb, next_run_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select w.id, v.definition -> 'trigger' -> 'schedule', w.next_run_at
    from workflows w join workflow_versions v on v.workflow_id = w.id and v.version = w.active_version
   where w.deleted_at is null and w.next_run_at <= now()
   order by w.next_run_at limit lim;
$$;
alter function wwa_workflows_due(integer) owner to wwa_owner;
revoke all on function wwa_workflows_due(integer) from public;
grant execute on function wwa_workflows_due(integer) to wwa_app;

create function wwa_workflow_fire(workflow uuid, expected timestamptz, next timestamptz) returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  w workflows%rowtype;
begin
  select * into w from workflows where id = workflow for update;
  if w.id is null or w.next_run_at is distinct from expected or next <= expected then
    return null;
  end if;
  update workflows set next_run_at = next where id = w.id;
  return wwa_workflow_begin(w, 'schedule', '', null);
end
$$;
alter function wwa_workflow_fire(uuid, timestamptz, timestamptz) owner to wwa_owner;
revoke all on function wwa_workflow_fire(uuid, timestamptz, timestamptz) from public;
grant execute on function wwa_workflow_fire(uuid, timestamptz, timestamptz) to wwa_app;

-- Outro sistema chamou o endereço. O segredo já é a prova; quem chama só fica sabendo se começou.
create function wwa_workflow_event(hash text, key text, input text) returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  w workflows%rowtype;
begin
  select * into w from workflows where event_hash = hash and deleted_at is null for update;
  if w.id is null or w.active_version is null or not exists (
    select 1 from workflow_versions v where v.workflow_id = w.id and v.version = w.active_version
       and v.definition -> 'trigger' ->> 'kind' = 'event') then
    return 'not_found';
  end if;
  if key is not null and exists (select 1 from workflow_runs r where r.workflow_id = w.id and r.dedup = key) then
    return 'repeated';
  end if;
  if (select count(*) from workflow_runs r where r.workflow_id = w.id and r.status = 'running') >= 100 then
    return 'busy';
  end if;
  return case when wwa_workflow_begin(w, 'event', input, key) is null then 'not_found' else 'started' end;
end
$$;
alter function wwa_workflow_event(text, text, text) owner to wwa_owner;
revoke all on function wwa_workflow_event(text, text, text) from public;
grant execute on function wwa_workflow_event(text, text, text) to wwa_app;

-- Vezes em andamento sem passo aberto: prontas para o próximo passo.
create function wwa_workflows_ready(lim integer) returns table (id uuid, definition jsonb, data text, results jsonb)
language sql stable security definer set search_path = public
as $$
  select r.id, r.definition, r.data,
         coalesce((select jsonb_agg(jsonb_build_object('stepId', a.workflow_step, 'status', a.status, 'output', a.output) order by a.created_at)
                     from agent_runs a where a.workflow_run_id = r.id), '[]'::jsonb)
    from workflow_runs r
   where r.status = 'running'
     and not exists (select 1 from agent_runs a where a.workflow_run_id = r.id and a.status in ('queued', 'running', 'awaiting_approval'))
   order by r.created_at limit lim;
$$;
alter function wwa_workflows_ready(integer) owner to wwa_owner;
revoke all on function wwa_workflows_ready(integer) from public;
grant execute on function wwa_workflows_ready(integer) to wwa_app;

-- Cria o próximo passo, só se a vez continua como o trabalhador a leu (`done` passos).
create function wwa_workflow_advance(run uuid, done integer, step text, agent uuid, input text) returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  r workflow_runs%rowtype;
begin
  select * into r from workflow_runs where id = run for update;
  if r.id is null or r.status <> 'running' or (select count(*) from agent_runs a where a.workflow_run_id = run) <> done then
    return 'stale';
  end if;
  if not exists (select 1 from organization_members m where m.organization_id = r.organization_id and m.user_id = r.created_by) then
    return 'no_person';
  end if;
  insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                          requester_chain, budget_micros, workflow_run_id, workflow_step, created_at)
  select r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, a.id, input, r.created_by,
         jsonb_build_array(jsonb_build_object('kind', 'person', 'id', r.created_by)),
         coalesce(a.run_budget_micros, d.run_budget_micros), r.id, step, clock_timestamp()
    from agents a left join agent_defaults d on d.workspace_id = a.workspace_id and d.environment = a.environment
   where a.id = agent and a.workspace_id = r.workspace_id and a.environment = r.environment and a.archived_at is null;
  return case when found then 'ok' else 'no_agent' end;
end
$$;
alter function wwa_workflow_advance(uuid, integer, text, uuid, text) owner to wwa_owner;
revoke all on function wwa_workflow_advance(uuid, integer, text, uuid, text) from public;
grant execute on function wwa_workflow_advance(uuid, integer, text, uuid, text) to wwa_app;

create function wwa_workflow_finish(run uuid, done integer, result text, why jsonb) returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  r workflow_runs%rowtype;
begin
  select * into r from workflow_runs where id = run for update;
  if r.id is null or r.status <> 'running' or (select count(*) from agent_runs a where a.workflow_run_id = run) <> done then
    return false;
  end if;
  update workflow_runs set status = case when why is null then 'completed' else 'stopped' end, output = result, stop = why,
         finished_at = clock_timestamp()
   where id = run;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.created_by, 'person',
          case when why is null then 'workflow.completed' else 'workflow.stopped' end, 'workflow', r.workflow_id,
          jsonb_build_object('workflowRunId', r.id) || coalesce(why, '{}'::jsonb));
  return true;
end
$$;
alter function wwa_workflow_finish(uuid, integer, text, jsonb) owner to wwa_owner;
revoke all on function wwa_workflow_finish(uuid, integer, text, jsonb) from public;
grant execute on function wwa_workflow_finish(uuid, integer, text, jsonb) to wwa_app;
