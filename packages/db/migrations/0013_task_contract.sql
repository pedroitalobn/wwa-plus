-- 0013 · Contrato de tarefa e fechamento com evidência (spec 110, fase E3-002). A tarefa pode levar um "concluído quando" verificável;
-- o harness fecha ENTREGUE (com evidência), PRECISA CONFERIR (sem como verificar) ou BLOQUEADO (escalada para a pessoa).

alter table agent_runs
  add column done_when jsonb check (done_when is null or jsonb_typeof(done_when) = 'object'),
  add column closing text check (closing in ('delivered', 'needs_review', 'blocked')),
  add column evidence jsonb;
-- Execuções que já terminaram antes do contrato: concluída sem critério é PRECISA CONFERIR; escalada é BLOQUEADO.
update agent_runs set closing = case status when 'completed' then 'needs_review' else 'blocked' end
 where status in ('completed', 'escalated');
alter table agent_runs add constraint agent_runs_closing_status
  check (
    (status = 'completed' and closing in ('delivered', 'needs_review'))
    or (status = 'escalated' and closing = 'blocked')
    or (status not in ('completed', 'escalated') and closing is null)
  );
alter table agent_runs add constraint agent_runs_evidence_delivered check (evidence is null or closing = 'delivered');

-- Pegar a execução devolve também o critério.
drop function wwa_run_claim(text, integer);
create function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint, done_when jsonb,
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
  returning r.id, r.lease_token, a.model, a.instructions, r.input, r.max_steps, r.budget_micros, r.done_when,
            r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.created_by
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

-- Terminar grava o fechamento e, quando ENTREGUE, a evidência.
drop function wwa_run_finish(uuid, bigint, text, text, text, jsonb);
create function wwa_run_finish(run uuid, token bigint, final_status text, final_output text, final_error text,
                               final_escalation jsonb, final_closing text, final_evidence jsonb)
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
         escalation = case when final_status = 'escalated' then coalesce(final_escalation, '{}'::jsonb) else null end,
         closing = case
                     when final_status = 'escalated' then 'blocked'
                     when final_status = 'completed' then coalesce(final_closing, 'needs_review')
                     else null
                   end,
         evidence = case when final_status = 'completed' and final_closing = 'delivered' then final_evidence else null end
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
alter function wwa_run_finish(uuid, bigint, text, text, text, jsonb, text, jsonb) owner to wwa_owner;
grant execute on function wwa_run_finish(uuid, bigint, text, text, text, jsonb, text, jsonb) to wwa_app;
