-- 0011 · Governor e Supervisor do WWA+ Harness (spec 043, fase E3-004). Teto de gasto por execução, gasto somado pelo banco a cada turno
-- do modelo e escalada para a pessoa (teto alcançado ou o mesmo resultado duas vezes). Valores em micro-dólares inteiros.

alter table agent_runs
  add column budget_micros bigint check (budget_micros between 1 and 1000000000),
  add column spent_micros bigint not null default 0 check (spent_micros >= 0),
  add column escalation jsonb;
alter table agent_runs drop constraint agent_runs_status_check;
alter table agent_runs add constraint agent_runs_status_check
  check (status in ('queued', 'running', 'completed', 'failed', 'canceled', 'escalated'));
alter table agent_runs add constraint agent_runs_escalation_status
  check ((status = 'escalated') = (escalation is not null));

-- O teto é dado por quem inicia a execução (o papel da aplicação já insere em agent_runs); o gasto, só as funções do trabalhador alteram.

-- Pegar a execução agora devolve também o teto e o gasto até aqui.
drop function wwa_run_claim(text, integer);
create function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint,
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
  returning r.id, r.lease_token, a.model, a.instructions, r.input, r.max_steps, r.budget_micros,
            r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.created_by
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

-- Gravar um turno do modelo soma o custo estimado ao gasto da execução, na mesma transação do evento.
create or replace function wwa_run_append(run uuid, token bigint, event_kind text, event_data jsonb) returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  next_seq integer;
  cost bigint := 0;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if event_kind = 'model_turn' and jsonb_typeof(event_data #> '{usage,costMicros}') = 'number' then
    cost := greatest((event_data #>> '{usage,costMicros}')::numeric, 0)::bigint;
  end if;
  select coalesce(max(e.seq), 0) + 1 into next_seq from agent_run_events e where e.run_id = run;
  insert into agent_run_events (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, seq, kind, data,
                                lease_token)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, next_seq, event_kind, event_data,
          token);
  if cost > 0 then
    update agent_runs set spent_micros = spent_micros + cost where id = run;
  end if;
  return next_seq;
end
$$;
alter function wwa_run_append(uuid, bigint, text, jsonb) owner to wwa_owner;

-- A escalada fica na auditoria do workspace, com o agente como autor (o trabalhador não tem contexto de tenant: grava pelo papel dono).
create policy audit_log_owner_insert on audit_log for insert to wwa_owner with check (true);
grant insert on audit_log to wwa_owner;

-- Terminar agora aceita a escalada para a pessoa (teto ou resultado repetido), com o registro estruturado e auditado.
drop function wwa_run_finish(uuid, bigint, text, text, text);
create function wwa_run_finish(run uuid, token bigint, final_status text, final_output text, final_error text,
                               final_escalation jsonb)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  if final_status not in ('completed', 'failed', 'canceled', 'escalated') then
    raise exception 'estado inválido' using errcode = '22023';
  end if;
  update agent_runs
     set status = final_status, output = final_output, error = left(final_error, 1000), finished_at = now(),
         lease_expires_at = null,
         escalation = case when final_status = 'escalated' then coalesce(final_escalation, '{}'::jsonb) else null end
   where id = run and status = 'running' and lease_token = token
  returning * into r;
  if r.id is null then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if final_status = 'escalated' then
    insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                           target_type, target_id, data)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'run.escalated',
            'run', r.id, r.escalation);
  end if;
  return true;
end
$$;
alter function wwa_run_finish(uuid, bigint, text, text, text, jsonb) owner to wwa_owner;
grant execute on function wwa_run_finish(uuid, bigint, text, text, text, jsonb) to wwa_app;
