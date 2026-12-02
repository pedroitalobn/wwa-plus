-- 0014 · Fila de mensagens, conversas paralelas e cadeia de quem pediu (spec 152, fase E3-008). Cada mensagem enviada vira um turno
-- (execução) da conversa; o que chega com o agente ocupado é direcionado ao turno em andamento ou espera numa fila editável. A cadeia
-- de quem pediu é gravada pelo banco e limita a ferramenta final ao direito da pessoa que começou.

alter table agents add column max_concurrency integer not null default 2 check (max_concurrency between 1 and 20);

create table agent_conversations (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  agent_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  delivery text not null default 'queue' check (delivery in ('queue', 'steer')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (id, workspace_id),
  foreign key (agent_id, workspace_id) references agents (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index agent_conversations_by_agent on agent_conversations (workspace_id, environment, agent_id, created_at desc);

create table conversation_messages (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  conversation_id uuid not null,
  body text not null check (char_length(body) between 1 and 20000),
  position integer not null,
  status text not null default 'queued' check (status in ('queued', 'steer_pending', 'steered', 'started', 'removed')),
  run_id uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (conversation_id, workspace_id) references agent_conversations (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index conversation_messages_queue on conversation_messages (conversation_id, position) where status = 'queued';

alter table agent_conversations enable row level security;
alter table agent_conversations force row level security;
create policy agent_conversations_tenant on agent_conversations for all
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
create policy agent_conversations_owner on agent_conversations for all to wwa_owner using (true) with check (true);

alter table conversation_messages enable row level security;
alter table conversation_messages force row level security;
create policy conversation_messages_tenant on conversation_messages for all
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
create policy conversation_messages_owner on conversation_messages for all to wwa_owner using (true) with check (true);

grant select, insert on agent_conversations to wwa_app;
grant update (title, delivery, archived_at) on agent_conversations to wwa_app;
grant select, insert on conversation_messages to wwa_app;
grant update (body, position, status, updated_at) on conversation_messages to wwa_app;
grant select on agent_conversations to wwa_owner;
grant select, insert, update on conversation_messages to wwa_owner;
grant insert on agent_runs to wwa_owner;

-- A aplicação só move a mensagem dentro do que a pessoa pode fazer: editar e reordenar na fila, apagar ou pedir para direcionar.
create function wwa_conversation_message_guard() returns trigger
language plpgsql
as $$
begin
  if current_user = 'wwa_owner' then
    new.updated_at := now();
    return new;
  end if;
  if old.status <> 'queued' then
    raise exception 'mensagem fora da fila' using errcode = '23514';
  end if;
  if new.status not in ('queued', 'steer_pending', 'removed') or new.run_id is distinct from old.run_id
     or new.created_by <> old.created_by or new.conversation_id <> old.conversation_id then
    raise exception 'mudança não permitida' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end
$$;
create trigger conversation_messages_guard before update on conversation_messages
  for each row execute function wwa_conversation_message_guard();

-- Execuções: conversa, execução mãe e cadeia de quem pediu.
alter table agent_runs
  add column conversation_id uuid,
  add column parent_run_id uuid references agent_runs (id),
  add column requester_chain jsonb not null default '[]'::jsonb check (jsonb_typeof(requester_chain) = 'array'),
  add foreign key (conversation_id, workspace_id) references agent_conversations (id, workspace_id);
create index agent_runs_by_conversation on agent_runs (conversation_id, created_at) where conversation_id is not null;
update agent_runs set requester_chain = jsonb_build_array(jsonb_build_object('kind', 'person', 'id', created_by));

-- Quem insere pela aplicação não escolhe a cadeia nem a execução mãe: a cadeia começa na pessoa do pedido. Só a delegação (papel dono)
-- estende a cadeia.
create function wwa_agent_runs_chain_guard() returns trigger
language plpgsql
as $$
begin
  if current_user <> 'wwa_owner' then
    new.created_by := coalesce(wwa_ctx_uuid('user_id'), new.created_by);
    new.parent_run_id := null;
    new.requester_chain := jsonb_build_array(jsonb_build_object('kind', 'person', 'id', new.created_by));
  end if;
  return new;
end
$$;
create trigger agent_runs_chain_guard before insert on agent_runs
  for each row execute function wwa_agent_runs_chain_guard();

-- Pegar a execução: pula agentes no limite de concorrência, prioriza a organização com menos execuções rodando e devolve o histórico
-- da conversa e a cadeia de quem pediu.
drop function wwa_run_claim(text, integer);
create function wwa_run_claim(worker_name text, lease_seconds integer)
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
            coalesce((select jsonb_agg(jsonb_build_object('input', h.input, 'output', h.output) order by h.created_at)
                        from (select p.input, p.output, p.created_at from agent_runs p
                               where p.conversation_id = r.conversation_id and p.id <> r.id and p.created_at < r.created_at
                                 and p.status = 'completed'
                               order by p.created_at desc limit 20) h), '[]'::jsonb),
            r.requester_chain,
            r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.created_by
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

-- O trabalhador consome os direcionamentos da conversa: viram eventos `steer` no diário, na ordem da fila.
create function wwa_run_take_steers(run uuid, token bigint)
returns table (seq integer, body text)
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  m record;
  next_seq integer;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if r.conversation_id is null then
    return;
  end if;
  for m in select * from conversation_messages
            where conversation_id = r.conversation_id and status = 'steer_pending'
            order by position, created_at
            for update loop
    select coalesce(max(e.seq), 0) + 1 into next_seq from agent_run_events e where e.run_id = run;
    insert into agent_run_events (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, seq, kind, data,
                                  lease_token)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, next_seq, 'steer',
            jsonb_build_object('messageId', m.id, 'body', m.body, 'by', m.created_by), token);
    update conversation_messages set status = 'steered', run_id = run where id = m.id;
    seq := next_seq;
    body := m.body;
    return next;
  end loop;
end
$$;
alter function wwa_run_take_steers(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_take_steers(uuid, bigint) to wwa_app;

-- Delegação: execução filha para outro agente do mesmo workspace e ambiente, com a cadeia estendida e a mesma pessoa de origem.
create function wwa_run_delegate(run uuid, token bigint, agent_name text, task text) returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  target uuid;
  child uuid;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  select a.id into target from agents a
   where a.workspace_id = r.workspace_id and a.environment = r.environment and a.archived_at is null
     and lower(a.name) = lower(trim(agent_name))
   order by a.created_at desc limit 1;
  if target is null then
    return null;
  end if;
  insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                          parent_run_id, requester_chain)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, target, left(task, 20000), r.created_by,
          r.id, r.requester_chain || jsonb_build_array(jsonb_build_object('kind', 'agent', 'id', r.agent_id)))
  returning id into child;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'run.delegated',
          'run', child, jsonb_build_object('parentRunId', r.id, 'agentId', target));
  return child;
end
$$;
alter function wwa_run_delegate(uuid, bigint, text, text) owner to wwa_owner;
grant execute on function wwa_run_delegate(uuid, bigint, text, text) to wwa_app;

-- Fim do turno: direcionamento que chegou tarde volta para o começo da fila, e a primeira da fila vira o próximo turno.
create function wwa_conversation_next_turn() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  m record;
  child uuid;
begin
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
alter function wwa_conversation_next_turn() owner to wwa_owner;
-- Sem "of status": cancelar muda o estado por gatilho sem citar a coluna no UPDATE.
create trigger agent_runs_next_turn after update on agent_runs
  for each row
  when (new.conversation_id is not null
        and new.status in ('completed', 'failed', 'canceled', 'escalated')
        and old.status not in ('completed', 'failed', 'canceled', 'escalated'))
  execute function wwa_conversation_next_turn();
