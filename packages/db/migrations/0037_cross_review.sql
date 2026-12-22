-- Revisão cruzada entre fornecedores (spec 132, E3-007). Ações sem desfazer são sempre revisadas; as entregas, quando alguém liga isso no
-- agente ou no workspace (vale o mais exigente). O parecer é um evento `review` do diário e o custo dele entra no gasto da execução.
alter table agents add column review_deliveries boolean not null default false;
alter table agent_defaults add column review_deliveries boolean not null default false;
-- A revisão da entrega, para as listas; a das ações fica no diário, junto do pedido de aprovação.
alter table agent_runs add column review jsonb;

drop function wwa_run_claim(text, integer);
create function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint, done_when jsonb,
  history jsonb, requester_chain jsonb,
  partner_id uuid, enterprise_id uuid, organization_id uuid, workspace_id uuid, environment environment, created_by uuid,
  agent_id uuid, area text, work text, autonomy text, purpose text, review_deliveries boolean
)
language sql volatile security definer set search_path = public
as $$
  with next as (
    select r.id from agent_runs r
      join agents a on a.id = r.agent_id
     where not r.cancel_requested
       and a.paused_at is null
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
            a.id, a.area, a.work, a.autonomy, r.purpose,
            a.review_deliveries or coalesce((select d.review_deliveries from agent_defaults d
                                              where d.workspace_id = r.workspace_id and d.environment = r.environment), false)
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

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
  elsif event_kind = 'review' then
    select coalesce(sum(greatest((o #>> '{usage,costMicros}')::numeric, 0)), 0)::bigint into cost
      from jsonb_array_elements(coalesce(event_data -> 'opinions', '[]'::jsonb)) o
     where jsonb_typeof(o #> '{usage,costMicros}') = 'number';
  end if;
  select coalesce(max(e.seq), 0) + 1 into next_seq from agent_run_events e where e.run_id = run;
  insert into agent_run_events (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, seq, kind, data,
                                lease_token)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, next_seq, event_kind, event_data,
          token);
  if cost > 0 then
    update agent_runs set spent_micros = spent_micros + cost where id = run;
  end if;
  if event_kind = 'review' and event_data ->> 'callId' is null then
    update agent_runs set review = event_data where id = run;
  end if;
  if event_kind = 'receipt' then
    insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                           target_type, target_id, data)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'action.executed',
            'run', run, event_data);
  end if;
  return next_seq;
end
$$;
alter function wwa_run_append(uuid, bigint, text, jsonb) owner to wwa_owner;
