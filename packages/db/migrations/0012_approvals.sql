-- 0012 · Portões pelo preço de desfazer e recibos assinados (spec 111, fase E3-003). Ação sem desfazer para a execução e pede a assinatura
-- de uma pessoa; a decisão entra no diário pelo banco e devolve a execução à fila. Recibo de ação com efeito vai para a auditoria.

alter table agent_runs drop constraint agent_runs_status_check;
alter table agent_runs add constraint agent_runs_status_check
  check (status in ('queued', 'running', 'awaiting_approval', 'completed', 'failed', 'canceled', 'escalated'));

create table run_approvals (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  run_id uuid not null,
  call_id text not null check (char_length(call_id) between 1 and 200),
  tool text not null check (char_length(tool) between 1 and 120),
  arguments jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'refused')),
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  unique (run_id, call_id),
  check ((status = 'pending') = (decided_by is null and decided_at is null)),
  foreign key (run_id, workspace_id) references agent_runs (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index run_approvals_pending on run_approvals (workspace_id, environment, requested_at) where status = 'pending';

alter table run_approvals enable row level security;
alter table run_approvals force row level security;
create policy run_approvals_tenant on run_approvals for all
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
create policy run_approvals_owner on run_approvals for all to wwa_owner using (true) with check (true);

-- A aplicação lê os pedidos e grava só a decisão; o pedido nasce pelo trabalhador (função abaixo).
grant select on run_approvals to wwa_app;
grant update (status) on run_approvals to wwa_app;
grant select, insert, update on run_approvals to wwa_owner;

-- Decisão: só de pendente para aprovado ou recusado; quem decidiu e quando vêm do contexto, nunca do pedido.
create function wwa_approval_decide_guard() returns trigger
language plpgsql
as $$
begin
  if old.status <> 'pending' or new.status not in ('approved', 'refused') then
    raise exception 'pedido já decidido' using errcode = '23514';
  end if;
  new.decided_by := wwa_ctx_uuid('user_id');
  new.decided_at := now();
  if new.decided_by is null then
    raise exception 'decisão sem pessoa' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger run_approvals_decide_guard before update on run_approvals
  for each row execute function wwa_approval_decide_guard();

-- Depois da decisão: evento no diário, auditoria com a pessoa como autora e a execução de volta à fila (se ainda aguardava).
create function wwa_approval_decided() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  next_seq integer;
begin
  select * into r from agent_runs where id = new.run_id for update;
  select coalesce(max(e.seq), 0) + 1 into next_seq from agent_run_events e where e.run_id = new.run_id;
  insert into agent_run_events (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, seq, kind, data,
                                lease_token)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.id, next_seq, 'approval',
          jsonb_build_object('approvalId', new.id, 'callId', new.call_id, 'decision', new.status, 'decidedBy', new.decided_by,
                             'decidedAt', new.decided_at),
          r.lease_token);
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, new.decided_by, 'person',
          case when new.status = 'approved' then 'approval.granted' else 'approval.refused' end, 'run', r.id,
          jsonb_build_object('approvalId', new.id, 'tool', new.tool, 'callId', new.call_id));
  if r.status = 'awaiting_approval' then
    update agent_runs set status = 'queued' where id = r.id;
  end if;
  return new;
end
$$;
alter function wwa_approval_decided() owner to wwa_owner;
create trigger run_approvals_decided after update of status on run_approvals
  for each row when (old.status = 'pending' and new.status <> 'pending') execute function wwa_approval_decided();

-- O trabalhador pede a aprovação: grava o pedido e o evento, audita com o agente como autor, para a execução e solta o aluguel.
create function wwa_run_request_approval(run uuid, token bigint, call text, tool_name text, args jsonb) returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  approval uuid;
  next_seq integer;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  insert into run_approvals (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, call_id, tool, arguments)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, call, tool_name, coalesce(args, '{}'))
  on conflict (run_id, call_id) do nothing
  returning id into approval;
  if approval is not null then
    select coalesce(max(e.seq), 0) + 1 into next_seq from agent_run_events e where e.run_id = run;
    insert into agent_run_events (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, seq, kind, data,
                                  lease_token)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, next_seq, 'approval_requested',
            jsonb_build_object('approvalId', approval, 'callId', call, 'tool', tool_name, 'arguments', coalesce(args, '{}')), token);
    insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                           target_type, target_id, data)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment,
            (select agent_id from agent_runs where id = run), 'agent', 'approval.requested', 'run', run,
            jsonb_build_object('approvalId', approval, 'tool', tool_name, 'callId', call));
  else
    select id into approval from run_approvals where run_id = run and call_id = call;
  end if;
  update agent_runs set status = 'awaiting_approval', lease_expires_at = null, worker = null where id = run;
  return approval;
end
$$;
alter function wwa_run_request_approval(uuid, bigint, text, text, jsonb) owner to wwa_owner;
grant execute on function wwa_run_request_approval(uuid, bigint, text, text, jsonb) to wwa_app;

-- Gravar um passo: o turno do modelo soma o custo (spec 043); o recibo de uma ação com efeito também vai para a auditoria.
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

-- Cancelar aguardando aprovação também encerra na hora (o trabalhador não tem a execução).
create or replace function wwa_run_cancel_queued() returns trigger
language plpgsql
as $$
begin
  if new.cancel_requested and not old.cancel_requested and old.status in ('queued', 'awaiting_approval') then
    new.status := 'canceled';
    new.finished_at := now();
  end if;
  return new;
end
$$;
