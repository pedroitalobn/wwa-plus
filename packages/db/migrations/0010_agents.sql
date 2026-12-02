-- 0010 · Agentes e execuções duráveis do WWA+ Harness (spec 010, fase E3-001). O diário de eventos é a fonte da verdade da execução;
-- o trabalhador pega a execução com aluguel e fencing, e toda gravação confere o token (quem perdeu o aluguel é recusado).

create table agents (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  name text not null check (char_length(name) between 1 and 80),
  instructions text not null default '' check (char_length(instructions) <= 20000),
  model text not null check (model ~ '^[a-z0-9_-]+/[A-Za-z0-9._:-]+$'),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table agent_runs (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null,
  input text not null check (char_length(input) between 1 and 20000),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'canceled')),
  output text,
  error text check (char_length(error) <= 1000),
  max_steps integer not null default 50 check (max_steps between 1 and 500),
  cancel_requested boolean not null default false,
  lease_token bigint not null default 0,
  lease_expires_at timestamptz,
  worker text,
  claims integer not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  unique (id, workspace_id),
  foreign key (agent_id, workspace_id) references agents (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index agent_runs_due on agent_runs (created_at) where status in ('queued', 'running');
create index agent_runs_by_workspace on agent_runs (workspace_id, environment, created_at desc);

create table agent_run_events (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  run_id uuid not null,
  seq integer not null check (seq >= 1),
  kind text not null check (kind ~ '^[a-z_]+$'),
  data jsonb not null default '{}'::jsonb,
  lease_token bigint not null,
  created_at timestamptz not null default now(),
  unique (run_id, seq),
  foreign key (run_id, workspace_id) references agent_runs (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table agents enable row level security;
alter table agents force row level security;
create policy agents_tenant on agents for all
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
create policy agents_owner on agents for select to wwa_owner using (true);

alter table agent_runs enable row level security;
alter table agent_runs force row level security;
create policy agent_runs_tenant on agent_runs for all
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
create policy agent_runs_owner on agent_runs for all to wwa_owner using (true) with check (true);

alter table agent_run_events enable row level security;
alter table agent_run_events force row level security;
create policy agent_run_events_tenant on agent_run_events for all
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
create policy agent_run_events_owner on agent_run_events for all to wwa_owner using (true) with check (true);

-- A aplicação cria agentes e execuções, lê o diário e pede cancelamento; quem executa é o trabalhador, pelas funções abaixo.
grant select, insert, update on agents to wwa_app;
grant select, insert on agent_runs to wwa_app;
grant update (cancel_requested) on agent_runs to wwa_app;
grant select on agent_run_events to wwa_app;
grant select on agents to wwa_owner;
grant select, update on agent_runs to wwa_owner;
grant select, insert on agent_run_events to wwa_owner;

-- Pega a próxima execução (na fila, ou com aluguel vencido de um trabalhador que caiu) e dá um token novo.
create function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer,
  partner_id uuid, enterprise_id uuid, organization_id uuid, workspace_id uuid, environment environment, created_by uuid
)
language sql volatile security definer set search_path = public
as $$
  with next as (
    select r.id from agent_runs r
     where not r.cancel_requested
       and (r.status = 'queued' or (r.status = 'running' and r.lease_expires_at < now()))
     order by r.created_at
     limit 1
     for update skip locked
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
  returning r.id, r.lease_token, a.model, a.instructions, r.input, r.max_steps,
            r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.created_by
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

-- Confere o aluguel: token atual, prazo em dia e execução ainda rodando.
create function wwa_run_check(run uuid, token bigint) returns text
language sql stable security definer set search_path = public
as $$
  select case
           when r.id is null then 'lost'
           when r.cancel_requested then 'canceled'
           when r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then 'lost'
           else 'ok'
         end
    from (select 1) x left join agent_runs r on r.id = run
$$;
alter function wwa_run_check(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_check(uuid, bigint) to wwa_app;

-- Renova o aluguel; devolve 'ok', 'lost' ou 'canceled'.
create function wwa_run_heartbeat(run uuid, token bigint, lease_seconds integer) returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  state text := wwa_run_check(run, token);
begin
  if state = 'ok' then
    update agent_runs set lease_expires_at = now() + make_interval(secs => least(greatest(lease_seconds, 5), 300))
     where id = run;
  end if;
  return state;
end
$$;
alter function wwa_run_heartbeat(uuid, bigint, integer) owner to wwa_owner;
grant execute on function wwa_run_heartbeat(uuid, bigint, integer) to wwa_app;

-- Diário da execução, para o trabalhador que tem o aluguel retomar do ponto em que parou.
create function wwa_run_journal(run uuid, token bigint)
returns table (seq integer, kind text, data jsonb)
language plpgsql stable security definer set search_path = public
as $$
begin
  if wwa_run_check(run, token) <> 'ok' then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return query select e.seq, e.kind, e.data from agent_run_events e where e.run_id = run order by e.seq;
end
$$;
alter function wwa_run_journal(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_journal(uuid, bigint) to wwa_app;

-- Grava um passo no diário; recusa (WW001) quem perdeu o aluguel. A trava da linha da execução põe as gravações em fila.
create function wwa_run_append(run uuid, token bigint, event_kind text, event_data jsonb) returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  next_seq integer;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  select coalesce(max(e.seq), 0) + 1 into next_seq from agent_run_events e where e.run_id = run;
  insert into agent_run_events (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, seq, kind, data,
                                lease_token)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, next_seq, event_kind, event_data,
          token);
  return next_seq;
end
$$;
alter function wwa_run_append(uuid, bigint, text, jsonb) owner to wwa_owner;
grant execute on function wwa_run_append(uuid, bigint, text, jsonb) to wwa_app;

-- Termina a execução (concluída, falhou ou cancelada); recusa quem perdeu o aluguel.
create function wwa_run_finish(run uuid, token bigint, final_status text, final_output text, final_error text) returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  if final_status not in ('completed', 'failed', 'canceled') then
    raise exception 'estado inválido' using errcode = '22023';
  end if;
  update agent_runs
     set status = final_status, output = final_output, error = left(final_error, 1000), finished_at = now(), lease_expires_at = null
   where id = run and status = 'running' and lease_token = token;
  if not found then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return true;
end
$$;
alter function wwa_run_finish(uuid, bigint, text, text, text) owner to wwa_owner;
grant execute on function wwa_run_finish(uuid, bigint, text, text, text) to wwa_app;

-- Cancelar uma execução ainda na fila encerra na hora (o trabalhador nunca a pega); em andamento, o trabalhador para no próximo passo.
create function wwa_run_cancel_queued() returns trigger
language plpgsql
as $$
begin
  if new.cancel_requested and not old.cancel_requested and old.status = 'queued' then
    new.status := 'canceled';
    new.finished_at := now();
  end if;
  return new;
end
$$;
create trigger agent_runs_cancel_queued before update of cancel_requested on agent_runs
  for each row execute function wwa_run_cancel_queued();
