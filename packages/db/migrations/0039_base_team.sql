-- 0039 · Time base com o Chefe (specs 102, 103 e 133, E5-001): função do membro, três áreas transversais e o pedido amplo dividido em partes.

alter table members add column title text check (char_length(title) between 1 and 120);

alter table agents drop constraint agents_area_check;
alter table agents add constraint agents_area_check check (area in ('chefe', 'atendimento', 'vendas', 'comercial', 'financas', 'inteligencia', 'marketing', 'logistica', 'rh', 'juridico', 'ti', 'compras', 'administrativo', 'sucesso', 'producao', 'contabil', 'projetos', 'qualidade', 'assistente', 'tarefas', 'comunicacoes'));
alter table agent_defaults drop constraint agent_defaults_area_check;
alter table agent_defaults add constraint agent_defaults_area_check check (area in ('chefe', 'atendimento', 'vendas', 'comercial', 'financas', 'inteligencia', 'marketing', 'logistica', 'rh', 'juridico', 'ti', 'compras', 'administrativo', 'sucesso', 'producao', 'contabil', 'projetos', 'qualidade', 'assistente', 'tarefas', 'comunicacoes'));
alter table roi_baselines drop constraint roi_baselines_area_check;
alter table roi_baselines add constraint roi_baselines_area_check check (area in ('chefe', 'atendimento', 'vendas', 'comercial', 'financas', 'inteligencia', 'marketing', 'logistica', 'rh', 'juridico', 'ti', 'compras', 'administrativo', 'sucesso', 'producao', 'contabil', 'projetos', 'qualidade', 'assistente', 'tarefas', 'comunicacoes'));

-- A parte é uma execução filha presa à chamada e à posição: retomar depois de uma queda não cria de novo.
-- `waiting_team`: a execução continua na fila, mas ninguém a pega enquanto as partes não terminam.
alter table agent_runs
  add column waiting_team boolean not null default false,
  add column parent_call_id text,
  add column parent_part integer,
  add constraint agent_runs_part check ((parent_call_id is null) = (parent_part is null)
                                        and (parent_call_id is null or parent_run_id is not null));
create unique index agent_runs_part_once on agent_runs (parent_run_id, parent_call_id, parent_part) where parent_call_id is not null;

create or replace function wwa_run_claim(worker_name text, lease_seconds integer)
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
       and not r.waiting_team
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

-- Quem está no time: agentes ativos do mesmo workspace e ambiente, menos quem pergunta.
create function wwa_run_team(run uuid, token bigint) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', a.name, 'area', a.area, 'title', m.title) order by a.created_at, a.id)
                     from agents a left join members m on m.id = a.member_id
                    where a.workspace_id = r.workspace_id and a.environment = r.environment and a.archived_at is null
                      and a.paused_at is null and a.id <> r.agent_id), '[]'::jsonb);
end
$$;
alter function wwa_run_team(uuid, bigint) owner to wwa_owner;
revoke all on function wwa_run_team(uuid, bigint) from public;
grant execute on function wwa_run_team(uuid, bigint) to wwa_app;

-- Divide em partes na primeira vez; nas seguintes, só lê. Com parte em aberto, solta o aluguel e espera.
create function wwa_run_split(run uuid, token bigint, call text, parts jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  p record;
  target uuid;
  child uuid;
  -- O que resta do teto do pedido, repartido: dividir não multiplica o gasto.
  share bigint;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if not exists (select 1 from agent_runs c where c.parent_run_id = run and c.parent_call_id = call) then
    share := case when r.budget_micros is not null
                  then greatest((r.budget_micros - r.spent_micros) / greatest(least(jsonb_array_length(parts), 8), 1), 1) end;
    for p in select value ->> 'agent' as agent, value ->> 'task' as task, ordinality as position
               from jsonb_array_elements(parts) with ordinality limit 8 loop
      select a.id into target from agents a
       where a.workspace_id = r.workspace_id and a.environment = r.environment and a.archived_at is null and a.paused_at is null
         and lower(a.name) = lower(trim(p.agent))
       order by a.created_at desc limit 1;
      -- Quem já está na cadeia não recebe parte: ninguém fica em círculo.
      if target is null or target = r.agent_id or coalesce(trim(p.task), '') = ''
         or r.requester_chain @> jsonb_build_array(jsonb_build_object('kind', 'agent', 'id', target)) then
        continue;
      end if;
      insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                              parent_run_id, parent_call_id, parent_part, requester_chain, budget_micros)
      values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, target, left(p.task, 20000), r.created_by,
              r.id, call, p.position, r.requester_chain || jsonb_build_array(jsonb_build_object('kind', 'agent', 'id', r.agent_id)),
              share)
      returning id into child;
      insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                             target_type, target_id, data)
      values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'run.delegated',
              'run', child, jsonb_build_object('parentRunId', r.id, 'agentId', target));
    end loop;
  end if;
  if exists (select 1 from agent_runs c where c.parent_run_id = run and c.parent_call_id = call
                and c.status in ('queued', 'running', 'awaiting_approval')) then
    update agent_runs set status = 'queued', waiting_team = true, lease_expires_at = null, worker = null where id = run;
    return null;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('part', c.parent_part, 'agent', a.name, 'status', c.status, 'closing', c.closing,
                                                       'output', left(c.output, 4000), 'error', c.error, 'escalation', c.escalation)
                                    order by c.parent_part)
                     from agent_runs c join agents a on a.id = c.agent_id
                    where c.parent_run_id = run and c.parent_call_id = call), '[]'::jsonb);
end
$$;
alter function wwa_run_split(uuid, bigint, text, jsonb) owner to wwa_owner;
revoke all on function wwa_run_split(uuid, bigint, text, jsonb) from public;
grant execute on function wwa_run_split(uuid, bigint, text, jsonb) to wwa_app;

-- A última parte a terminar chama o Chefe de volta. Trancar a execução mãe primeiro evita que as duas pontas se percam uma da outra.
create function wwa_run_part_done() returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- Mãe já encerrada (cancelada) não é trancada: o cancelamento das partes nunca espera por ela.
  perform 1 from agent_runs where id = new.parent_run_id and status in ('queued', 'running') for update;
  update agent_runs p set waiting_team = false
   where p.id = new.parent_run_id and p.waiting_team
     and not exists (select 1 from agent_runs c
                      where c.parent_run_id = p.id and c.parent_call_id is not null
                        and c.status in ('queued', 'running', 'awaiting_approval'));
  return null;
end
$$;
alter function wwa_run_part_done() owner to wwa_owner;
create trigger agent_runs_part_done after update on agent_runs
  for each row
  when (new.parent_call_id is not null
        and new.status in ('completed', 'failed', 'canceled', 'escalated')
        and old.status not in ('completed', 'failed', 'canceled', 'escalated'))
  execute function wwa_run_part_done();

-- Cancelar o pedido cancela as partes em aberto. Roda no trabalhador, fora da transação de quem cancelou: a mãe nunca fica trancada
-- enquanto espera uma filha.
create or replace function wwa_run_settle_canceled() returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  settled integer;
begin
  update agent_runs set cancel_requested = true
   where id in (
     select c.id from agent_runs c join agent_runs p on p.id = c.parent_run_id
      where c.parent_call_id is not null and not c.cancel_requested
        and c.status in ('queued', 'running', 'awaiting_approval') and p.status = 'canceled'
      limit 100
      for update of c skip locked
   );
  update agent_runs set status = 'canceled', error = 'cancelada', finished_at = now(), lease_expires_at = null
   where id in (
     select id from agent_runs
      where cancel_requested
        and (status in ('queued', 'awaiting_approval') or (status = 'running' and lease_expires_at < now()))
      limit 100
      for update skip locked
   );
  get diagnostics settled = row_count;
  return settled;
end
$$;
alter function wwa_run_settle_canceled() owner to wwa_owner;
create index agent_runs_open_parts on agent_runs (parent_run_id)
  where parent_call_id is not null and status in ('queued', 'running', 'awaiting_approval');
