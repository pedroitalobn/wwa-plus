-- 0015 · Inbox e handoff para pessoa (spec 015, fase E4-003). A pessoa assume a conversa (o agente para), as mensagens que chegam ficam
-- com ela, ela responde como pessoa e devolve ao agente, que retoma com a troca no histórico.

alter table agent_conversations
  add column handled_by uuid,
  add column handled_since timestamptz,
  add constraint agent_conversations_handled check ((handled_by is null) = (handled_since is null));
grant update (handled_by, handled_since) on agent_conversations to wwa_app;

-- Só a pessoa do contexto assume uma conversa livre, e só quem assumiu devolve.
create function wwa_conversation_handoff_guard() returns trigger
language plpgsql
as $$
begin
  if current_user = 'wwa_owner' or new.handled_by is not distinct from old.handled_by then
    return new;
  end if;
  if new.handled_by is not null then
    if old.handled_by is not null or new.handled_by <> wwa_ctx_uuid('user_id') then
      raise exception 'conversa já assumida' using errcode = '23514';
    end if;
    new.handled_since := now();
  else
    if old.handled_by is distinct from wwa_ctx_uuid('user_id') then
      raise exception 'só quem assumiu devolve a conversa' using errcode = '23514';
    end if;
    new.handled_since := null;
  end if;
  return new;
end
$$;
create trigger agent_conversations_handoff_guard before update on agent_conversations
  for each row execute function wwa_conversation_handoff_guard();

alter table conversation_messages
  add column kind text not null default 'inbound' check (kind in ('inbound', 'reply'));
alter table conversation_messages drop constraint conversation_messages_status_check;
alter table conversation_messages add constraint conversation_messages_status_check
  check (status in ('queued', 'steer_pending', 'steered', 'started', 'removed', 'held', 'sent'));
alter table conversation_messages add constraint conversation_messages_reply_sent check ((kind = 'reply') = (status = 'sent'));

-- Resposta só de quem assumiu; mensagem segura só com a conversa assumida; o autor é sempre a pessoa do contexto.
create function wwa_conversation_message_insert_guard() returns trigger
language plpgsql
as $$
declare
  handler uuid := (select handled_by from agent_conversations where id = new.conversation_id);
begin
  if current_user = 'wwa_owner' then
    return new;
  end if;
  new.created_by := coalesce(wwa_ctx_uuid('user_id'), new.created_by);
  if new.kind = 'reply' and handler is distinct from new.created_by then
    raise exception 'só quem assumiu responde' using errcode = '23514';
  end if;
  if new.status = 'held' and handler is null then
    raise exception 'conversa não está com uma pessoa' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger conversation_messages_insert_guard before insert on conversation_messages
  for each row execute function wwa_conversation_message_insert_guard();

-- Com a conversa assumida, o fim de um turno não começa o próximo da fila.
create or replace function wwa_conversation_next_turn() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  m record;
  child uuid;
begin
  if (select handled_by from agent_conversations where id = new.conversation_id) is not null then
    return new;
  end if;
  if exists (select 1 from agent_runs x
              where x.conversation_id = new.conversation_id and x.id <> new.id
                and x.status in ('queued', 'running', 'awaiting_approval')) then
    return new;
  end if;
  update conversation_messages
     set status = 'queued',
         position = (select coalesce(min(q.position), 1) - 1 from conversation_messages q
                      where q.conversation_id = new.conversation_id and q.status = 'queued')
   where conversation_id = new.conversation_id and status = 'steer_pending';
  select * into m from conversation_messages
   where conversation_id = new.conversation_id and status = 'queued'
   order by position, created_at limit 1
   for update;
  if m.id is null then
    return new;
  end if;
  insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                          conversation_id, requester_chain)
  values (new.partner_id, new.enterprise_id, new.organization_id, new.workspace_id, new.environment, new.agent_id, m.body,
          m.created_by, new.conversation_id, jsonb_build_array(jsonb_build_object('kind', 'person', 'id', m.created_by)))
  returning id into child;
  update conversation_messages set status = 'started', run_id = child where id = m.id;
  return new;
end
$$;

-- Histórico do turno: turnos concluídos, mensagens que ficaram com a pessoa e as respostas dela, na ordem.
create or replace function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint, done_when jsonb,
  history jsonb, requester_chain jsonb,
  partner_id uuid, enterprise_id uuid, organization_id uuid, workspace_id uuid, environment environment, created_by uuid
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
  returning r.id, r.lease_token, a.model, a.instructions, r.input, r.max_steps, r.budget_micros, r.done_when,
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
            r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.created_by
$$;
