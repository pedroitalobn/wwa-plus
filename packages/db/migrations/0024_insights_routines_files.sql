-- 0024 · Painéis, agenda e biblioteca (specs 141, 142 e 143, fase E6-005).
-- ROI: linha de base por área (minutos que uma entrega poupa e o custo da hora de quem faria), definida pela empresa; o valor é estimativa.
-- Agenda: rotinas por agente (diária, semanal ou a cada N horas, no fuso escolhido) que o trabalhador dispara pela função abaixo.
-- Biblioteca: arquivos que os agentes salvam pela execução, com exclusão lógica.

create table roi_baselines (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  area text not null check (area in ('chefe', 'atendimento', 'vendas', 'comercial', 'financas', 'inteligencia', 'marketing', 'logistica', 'rh', 'juridico', 'ti', 'compras', 'administrativo', 'sucesso', 'producao', 'contabil', 'projetos', 'qualidade')),
  minutes_per_delivery integer not null check (minutes_per_delivery between 1 and 10000),
  hourly_cost_micros bigint not null check (hourly_cost_micros between 0 and 100000000000),
  updated_by uuid not null references users (id),
  updated_at timestamptz not null default now(),
  unique (workspace_id, environment, area),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table agent_routines (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null references agents (id),
  task text not null check (char_length(task) between 1 and 2000),
  kind text not null check (kind in ('daily', 'weekly', 'hourly')),
  at_time text check (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  weekday integer check (weekday between 0 and 6),
  every_hours integer check (every_hours between 1 and 168),
  timezone text not null check (char_length(timezone) between 1 and 64),
  next_run_at timestamptz not null,
  paused boolean not null default false,
  done_when jsonb,
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((kind = 'hourly') = (every_hours is not null)),
  check ((kind <> 'hourly') = (at_time is not null)),
  check ((kind = 'weekly') = (weekday is not null)),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index agent_routines_due on agent_routines (next_run_at) where not paused and deleted_at is null;

alter table agent_runs add column routine_id uuid references agent_routines (id);

create table agent_files (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null references agents (id),
  run_id uuid references agent_runs (id),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (char_length(mime) between 3 and 120),
  content text not null check (char_length(content) <= 200000),
  size_bytes integer not null check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index agent_files_by_workspace on agent_files (workspace_id, environment, created_at desc) where deleted_at is null;

alter table roi_baselines enable row level security;
alter table roi_baselines force row level security;
create policy roi_baselines_tenant on roi_baselines for all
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
create policy roi_baselines_owner on roi_baselines for all to wwa_owner using (true) with check (true);

alter table agent_routines enable row level security;
alter table agent_routines force row level security;
create policy agent_routines_tenant on agent_routines for all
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
create policy agent_routines_owner on agent_routines for all to wwa_owner using (true) with check (true);

alter table agent_files enable row level security;
alter table agent_files force row level security;
create policy agent_files_tenant on agent_files for all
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
create policy agent_files_owner on agent_files for all to wwa_owner using (true) with check (true);

grant select, insert, update on roi_baselines, agent_routines to wwa_app;
grant select, update on agent_files to wwa_app;
grant select, update on agent_routines to wwa_owner;
grant select on agent_defaults to wwa_owner;
grant select, insert on agent_files to wwa_owner;

-- Rotinas vencidas, para o trabalhador (que não tem contexto de pessoa) calcular a próxima vez no fuso e disparar.
create function wwa_routines_due(lim integer)
returns table (id uuid, kind text, at_time text, weekday integer, every_hours integer, timezone text, next_run_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select r.id, r.kind, r.at_time, r.weekday, r.every_hours, r.timezone, r.next_run_at
    from agent_routines r join agents a on a.id = r.agent_id
   where not r.paused and r.deleted_at is null and a.archived_at is null and r.next_run_at <= now()
   order by r.next_run_at limit lim;
$$;
alter function wwa_routines_due(integer) owner to wwa_owner;
grant execute on function wwa_routines_due(integer) to wwa_app;

-- Dispara uma rotina uma vez: só se ela ainda vence em `expected` (dois trabalhadores não disparam a mesma vez). A execução nasce como
-- se a pessoa que criou a rotina pedisse, com o orçamento do agente ou o padrão do workspace, e a próxima vez avança para `next`.
create function wwa_routine_fire(routine uuid, expected timestamptz, next timestamptz) returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  rt agent_routines%rowtype;
  budget bigint;
  run uuid;
begin
  select * into rt from agent_routines where id = routine for update;
  if rt.id is null or rt.paused or rt.deleted_at is not null or rt.next_run_at <> expected or next <= expected then
    return null;
  end if;
  select coalesce(a.run_budget_micros, d.run_budget_micros) into budget
    from agents a left join agent_defaults d on d.workspace_id = a.workspace_id and d.environment = a.environment
   where a.id = rt.agent_id;
  insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                          requester_chain, budget_micros, done_when, routine_id)
  values (rt.partner_id, rt.enterprise_id, rt.organization_id, rt.workspace_id, rt.environment, rt.agent_id, rt.task, rt.created_by,
          jsonb_build_array(jsonb_build_object('kind', 'person', 'id', rt.created_by)), budget, rt.done_when, rt.id)
  returning id into run;
  update agent_routines set next_run_at = next where id = rt.id;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (rt.partner_id, rt.enterprise_id, rt.organization_id, rt.workspace_id, rt.environment, rt.agent_id, 'agent', 'routine.fired',
          'agent_routine', rt.id, jsonb_build_object('runId', run));
  return run;
end
$$;
alter function wwa_routine_fire(uuid, timestamptz, timestamptz) owner to wwa_owner;
grant execute on function wwa_routine_fire(uuid, timestamptz, timestamptz) to wwa_app;

-- O agente salva um arquivo pela execução que está rodando (aluguel e fencing), com auditoria.
create function wwa_run_save_file(run uuid, token bigint, file_name text, file_mime text, file_content text) returns uuid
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
  insert into agent_files (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, run_id, name, mime, content,
                           size_bytes)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, r.id, left(trim(file_name), 200),
          file_mime, left(file_content, 200000), octet_length(left(file_content, 200000)))
  returning id into saved;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'file.saved',
          'agent_file', saved, jsonb_build_object('runId', r.id, 'name', left(trim(file_name), 200)));
  return saved;
end
$$;
alter function wwa_run_save_file(uuid, bigint, text, text, text) owner to wwa_owner;
grant execute on function wwa_run_save_file(uuid, bigint, text, text, text) to wwa_app;
