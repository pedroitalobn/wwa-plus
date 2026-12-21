-- 0036 · Fábrica de conhecimento (spec 117, fase E3-006). Agente ou pessoa sinaliza o que está errado ou falta; o Curador fecha cada sinal
-- numa execução própria: corrige com a frase da fonte, propõe a uma pessoa ou mantém. O que mudou fica no sinal, para voltar atrás.

create table knowledge_signals (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  problem text not null check (problem in ('wrong', 'missing')),
  -- A página ou a skill, quando o assunto casou com uma; senão, só o texto.
  subject text not null check (char_length(subject) between 1 and 200),
  entity_id uuid references map_entities (id),
  skill_id uuid references skills (id),
  detail text not null check (char_length(detail) between 1 and 1000),
  evidence text check (char_length(evidence) <= 1000),
  suggestion text check (char_length(suggestion) <= 1000),
  origin_kind text not null check (origin_kind in ('person', 'agent')),
  origin_id uuid not null,
  run_id uuid references agent_runs (id),
  times integer not null default 1 check (times >= 1),
  status text not null default 'open' check (status in ('open', 'proposed', 'applied', 'kept', 'dismissed', 'undone')),
  -- O que o Curador disse, por que espera uma pessoa e o que muda.
  reason text check (char_length(reason) <= 1000),
  hold text check (hold in ('no_source', 'policy', 'person_fact', 'older_source', 'removal', 'rejected_before', 'skill')),
  change jsonb check (jsonb_typeof(change) = 'object'),
  curation_run_id uuid references agent_runs (id),
  attempts integer not null default 0 check (attempts >= 0),
  decided_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (entity_id is null or skill_id is null),
  check (status not in ('proposed', 'applied', 'undone') or change is not null),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index knowledge_signals_list on knowledge_signals (workspace_id, environment, created_at desc);
create index knowledge_signals_run on knowledge_signals (curation_run_id) where curation_run_id is not null;

alter table knowledge_signals enable row level security;
alter table knowledge_signals force row level security;
create policy knowledge_signals_tenant on knowledge_signals for all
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
create policy knowledge_signals_owner on knowledge_signals for all to wwa_owner using (true) with check (true);
grant select, insert, update on knowledge_signals to wwa_app, wwa_owner;

-- `brain_curation`: a execução só alcança as ferramentas do Curador para o sinal dela.
alter table agent_runs drop constraint agent_runs_purpose_check;
alter table agent_runs add constraint agent_runs_purpose_check check (purpose in ('task', 'brain_reading', 'brain_curation'));
-- A passada noturna é uma rotina da agenda; uma por workspace e ambiente.
alter table agent_routines add column purpose text not null default 'task' check (purpose in ('task', 'brain_curation'));
create unique index agent_routines_curation on agent_routines (workspace_id, environment) where purpose = 'brain_curation' and deleted_at is null;

-- Guarda um sinal; o mesmo problema que ainda espera soma em vez de repetir. Roda com o papel de quem chama.
create function wwa_signal_flag(partner uuid, enterprise uuid, organization uuid, workspace uuid, env environment, actor_kind text, actor uuid,
                                run uuid, signal jsonb) returns uuid
language plpgsql volatile set search_path = public
as $$
declare
  subject_text text := signal->>'subject';
  entity uuid;
  skill uuid;
  label text;
  saved uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(workspace::text || env::text, 36));
  select e.id, e.name into entity, label from map_entities e
   where e.workspace_id = workspace and e.environment = env
     and (e.id::text = lower(subject_text) or wwa_name_key(e.name) = wwa_name_key(subject_text))
   order by (e.id::text = lower(subject_text)) desc, e.created_at, e.id limit 1;
  if entity is null then
    select s.id, s.name into skill, label from skills s
     where s.workspace_id = workspace and s.environment = env and s.deleted_at is null
       and (s.id::text = lower(subject_text) or wwa_fold(s.name) = wwa_fold(subject_text))
     order by s.created_at, s.id limit 1;
  end if;
  update knowledge_signals k
     set times = k.times + case when k.run_id is not distinct from run and run is not null then 0 else 1 end,
         evidence = coalesce(k.evidence, signal->>'evidence'),
         suggestion = coalesce(k.suggestion, signal->>'suggestion'),
         updated_at = clock_timestamp()
   where k.id = (select x.id from knowledge_signals x
                  where x.workspace_id = workspace and x.environment = env and x.status in ('open', 'proposed')
                    and x.entity_id is not distinct from entity and x.skill_id is not distinct from skill
                    and wwa_fold(x.subject) = wwa_fold(coalesce(label, subject_text))
                    and wwa_fold(x.detail) = wwa_fold(signal->>'detail')
                  order by x.created_at limit 1)
  returning k.id into saved;
  if saved is null then
    insert into knowledge_signals (partner_id, enterprise_id, organization_id, workspace_id, environment, problem, subject, entity_id, skill_id,
                                   detail, evidence, suggestion, origin_kind, origin_id, run_id, created_at, updated_at)
    values (partner, enterprise, organization, workspace, env, signal->>'problem', coalesce(label, subject_text), entity, skill,
            signal->>'detail', signal->>'evidence', signal->>'suggestion', actor_kind, actor, run, clock_timestamp(), clock_timestamp())
    returning id into saved;
  end if;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (partner, enterprise, organization, workspace, env, actor, actor_kind, 'knowledge.flagged', 'knowledge_signal', saved,
          jsonb_strip_nulls(jsonb_build_object('problem', signal->>'problem', 'runId', run)));
  return saved;
end
$$;
revoke all on function wwa_signal_flag(uuid, uuid, uuid, uuid, environment, text, uuid, uuid, jsonb) from public;
grant execute on function wwa_signal_flag(uuid, uuid, uuid, uuid, environment, text, uuid, uuid, jsonb) to wwa_app, wwa_owner;

create function wwa_run_flag_knowledge(run uuid, token bigint, signal jsonb) returns jsonb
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
  saved := wwa_signal_flag(r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, 'agent', r.agent_id, r.id, signal);
  return (select jsonb_build_object('id', k.id, 'subject', k.subject, 'known', k.entity_id is not null or k.skill_id is not null, 'times', k.times)
            from knowledge_signals k where k.id = saved);
end
$$;
alter function wwa_run_flag_knowledge(uuid, bigint, jsonb) owner to wwa_owner;
grant execute on function wwa_run_flag_knowledge(uuid, bigint, jsonb) to wwa_app;

-- O sinal desta execução, com a página ou a skill de que ele fala. Nulo se o sinal já fechou ou se a execução não é de curadoria.
create function wwa_run_signal_part(run uuid, token bigint) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return (
    select jsonb_build_object(
      'problem', k.problem, 'subject', k.subject, 'detail', k.detail, 'evidence', k.evidence, 'suggestion', k.suggestion,
      'page', (select jsonb_build_object(
          'id', e.id, 'kind', e.kind, 'name', e.name,
          'facts', coalesce((
            select jsonb_agg(jsonb_build_object(
                     'id', f.id, 'text', f.text, 'sourceKind', f.source_kind,
                     'sources', coalesce((select jsonb_agg(distinct s.name) from brain_receipts c join brain_sources s on s.id = c.source_id
                                           where c.fact_id = f.id), '[]'::jsonb),
                     'newest', (select max(s.created_at) from brain_receipts c join brain_sources s on s.id = c.source_id where c.fact_id = f.id))
                   order by f.created_at, f.id)
              from (select * from map_facts x where x.entity_id = e.id and x.status = 'accepted' order by x.created_at, x.id limit 200) f), '[]'::jsonb),
          'refused', coalesce((select jsonb_agg(f.text order by f.created_at, f.id) from map_facts f
                                where f.entity_id = e.id and f.status = 'rejected'), '[]'::jsonb))
        from map_entities e where e.id = k.entity_id),
      'skill', (select jsonb_build_object('id', s.id, 'name', s.name, 'instructions', s.instructions)
                  from skills s where s.id = k.skill_id and s.deleted_at is null),
      'sources', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'createdAt', s.created_at)) from brain_sources s
                            where s.workspace_id = r.workspace_id and s.environment = r.environment and s.deleted_at is null), '[]'::jsonb))
      from knowledge_signals k where k.curation_run_id = r.id and k.status = 'open');
end
$$;
alter function wwa_run_signal_part(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_signal_part(uuid, bigint) to wwa_app;

-- Aplica a mudança de um sinal na página ou na skill e devolve a mudança com o fato novo; nulo se o que ela mudaria já não está igual.
-- Roda com o papel de quem chama: o Curador (com prova) ou a pessoa que aceitou.
create function wwa_signal_apply(k knowledge_signals, entity uuid, change jsonb, actor_kind text, actor uuid, run uuid) returns jsonb
language plpgsql volatile set search_path = public
as $$
declare
  before_text text := change->>'before';
  after_text text := change->>'after';
  body text;
  old_kind text;
  src uuid;
  fact uuid;
  fact_status text;
begin
  if k.skill_id is not null then
    select instructions into body from skills where id = k.skill_id and deleted_at is null for update;
    if body is null or (before_text is not null and char_length(body) - char_length(replace(body, before_text, '')) <> char_length(before_text)) then
      return null;
    end if;
    body := case when before_text is null then body || E'\n\n' || after_text else replace(body, before_text, coalesce(after_text, '')) end;
    if char_length(body) not between 1 and 50000 then
      return null;
    end if;
    update skills set instructions = body, context_tokens = ceil(char_length(body) / 4.0) where id = k.skill_id;
    return change;
  end if;
  -- Primeiro tudo que pode recusar, depois as escritas: quem recebe nulo não mudou nada.
  if change->>'factId' is not null then
    select source_kind into old_kind from map_facts
     where id = (change->>'factId')::uuid and entity_id = entity and status = 'accepted' and text = before_text for update;
    -- O que uma pessoa escreveu ou aceitou, só uma pessoa muda.
    if old_kind is null or (actor_kind = 'agent' and old_kind <> 'document') then
      return null;
    end if;
  end if;
  if after_text is not null then
    if change->>'quote' is not null then
      select id into src from brain_sources where id = (change->>'sourceId')::uuid and deleted_at is null for share;
    end if;
    if src is null and actor_kind = 'agent' then
      return null;
    end if;
    select id, status into fact, fact_status from map_facts
     where entity_id = entity and wwa_fold(text) = wwa_fold(after_text) and id is distinct from (change->>'factId')::uuid
     order by (status = 'accepted') desc, created_at limit 1 for update;
    if fact_status = 'accepted' or (fact_status = 'rejected' and actor_kind = 'agent') then
      return null;
    end if;
  end if;
  -- Recusado, e não retirado: reler a fonte antiga não o traz de volta.
  update map_facts set status = 'rejected' where id = (change->>'factId')::uuid;
  if after_text is null then
    return change;
  end if;
  if fact is null then
    insert into map_facts (partner_id, enterprise_id, organization_id, workspace_id, environment, entity_id, text, status, source_kind, source_id,
                           run_id, created_at)
    values (k.partner_id, k.enterprise_id, k.organization_id, k.workspace_id, k.environment, entity, after_text, 'accepted',
            case when src is null then 'person' else 'document' end, coalesce(src, actor), run, clock_timestamp())
    returning id into fact;
  else
    update map_facts set status = 'accepted', text = after_text, source_kind = case when src is null then 'person' else 'document' end,
                         source_id = coalesce(src, actor), run_id = run
     where id = fact;
  end if;
  if src is not null then
    insert into brain_receipts (partner_id, enterprise_id, organization_id, workspace_id, environment, fact_id, source_id, part, quote, run_id,
                                created_at)
    values (k.partner_id, k.enterprise_id, k.organization_id, k.workspace_id, k.environment, fact, src, (change->>'part')::integer,
            change->>'quote', run, clock_timestamp())
    on conflict do nothing;
  end if;
  return change || jsonb_build_object('newFactId', fact);
end
$$;
revoke all on function wwa_signal_apply(knowledge_signals, uuid, jsonb, text, uuid, uuid) from public;
grant execute on function wwa_signal_apply(knowledge_signals, uuid, jsonb, text, uuid, uuid) to wwa_app, wwa_owner;

-- O Curador fecha o sinal. A régua já foi aplicada no núcleo; aqui se confere o que pode ter mudado desde a leitura.
create function wwa_run_signal_close(run uuid, token bigint, outcome jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  k knowledge_signals%rowtype;
  entity uuid;
  done jsonb := outcome->'change';
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  select * into k from knowledge_signals where curation_run_id = r.id and status = 'open' for update;
  if k.id is null then
    return jsonb_build_object('status', 'gone');
  end if;
  if outcome->>'status' not in ('applied', 'proposed', 'kept') then
    raise exception 'situação inválida: %', outcome->>'status';
  end if;
  if jsonb_typeof(done) is distinct from 'object' then
    done := null;
  end if;
  entity := k.entity_id;
  if outcome->>'status' = 'applied' then
    -- Skill e política nunca mudam sem uma pessoa, venha o que vier do núcleo.
    if k.skill_id is not null or done is null then
      return jsonb_build_object('status', 'stale');
    end if;
    perform pg_advisory_xact_lock(hashtextextended(r.workspace_id::text || r.environment::text, 35));
    -- Num bloco próprio: se a mudança não vale mais, a página criada para ela também não fica.
    begin
      if entity is null then
        entity := wwa_brain_entity(r, done->'page'->>'kind', done->'page'->>'name');
      end if;
      if (select e.kind from map_entities e where e.id = entity) <> 'politica' then
        done := wwa_signal_apply(k, entity, done, 'agent', r.agent_id, r.id);
      else
        done := null;
      end if;
      if done is null then
        raise exception 'mudança que não vale mais' using errcode = 'WW002';
      end if;
    exception when sqlstate 'WW002' then
      return jsonb_build_object('status', 'stale');
    end;
  end if;
  update knowledge_signals
     set status = outcome->>'status', reason = outcome->>'reason', hold = outcome->>'hold', change = done, entity_id = entity,
         updated_at = clock_timestamp()
   where id = k.id;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'knowledge.curated',
          'knowledge_signal', k.id, jsonb_build_object('runId', r.id, 'status', outcome->>'status'));
  return jsonb_build_object('status', 'ok');
end
$$;
alter function wwa_run_signal_close(uuid, bigint, jsonb) owner to wwa_owner;
grant execute on function wwa_run_signal_close(uuid, bigint, jsonb) to wwa_app;

-- Desfaz a mudança de um sinal aplicado: o fato de antes volta (se a fonte dele ainda existe) e o novo fica recusado.
create function wwa_signal_undo(k knowledge_signals) returns boolean
language plpgsql volatile set search_path = public
as $$
declare
  before_text text := k.change->>'before';
  after_text text := k.change->>'after';
  body text;
  piece text;
begin
  if k.skill_id is not null then
    piece := case when before_text is null then E'\n\n' || after_text else after_text end;
    select instructions into body from skills where id = k.skill_id and deleted_at is null for update;
    if body is null or piece is null or char_length(body) - char_length(replace(body, piece, '')) <> char_length(piece) then
      return false;
    end if;
    body := replace(body, piece, coalesce(before_text, ''));
    update skills set instructions = body, context_tokens = ceil(char_length(body) / 4.0) where id = k.skill_id;
    return true;
  end if;
  update map_facts set status = 'rejected' where id = (k.change->>'newFactId')::uuid and status = 'accepted';
  update map_facts f
     set status = case when f.source_kind <> 'document' or exists (select 1 from brain_receipts c where c.fact_id = f.id)
                       then 'accepted' else 'withdrawn' end
   where f.id = (k.change->>'factId')::uuid and f.status = 'rejected';
  return true;
end
$$;
revoke all on function wwa_signal_undo(knowledge_signals) from public;
grant execute on function wwa_signal_undo(knowledge_signals) to wwa_app;

-- Dispara uma rotina uma vez. A passada do Curador cria uma execução por sinal que ainda espera, até 3 tentativas cada; as outras, uma só.
create or replace function wwa_routine_fire(routine uuid, expected timestamptz, next timestamptz) returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  rt agent_routines%rowtype;
  budget bigint;
  run uuid;
  waiting record;
begin
  select * into rt from agent_routines where id = routine for update;
  if rt.id is null or rt.paused or rt.deleted_at is not null or rt.next_run_at <> expected or next <= expected then
    return null;
  end if;
  select coalesce(a.run_budget_micros, d.run_budget_micros) into budget
    from agents a left join agent_defaults d on d.workspace_id = a.workspace_id and d.environment = a.environment
   where a.id = rt.agent_id;
  if rt.purpose = 'brain_curation' then
    for waiting in
      select k.id, k.subject from knowledge_signals k left join agent_runs x on x.id = k.curation_run_id
       where k.workspace_id = rt.workspace_id and k.environment = rt.environment and k.status = 'open' and k.attempts < 3
         and (x.id is null or x.status not in ('queued', 'running', 'awaiting_approval'))
       order by k.created_at, k.id limit 50 for update of k skip locked
    loop
      insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                              requester_chain, budget_micros, routine_id, purpose, created_at)
      values (rt.partner_id, rt.enterprise_id, rt.organization_id, rt.workspace_id, rt.environment, rt.agent_id,
              'Revise o sinal sobre "' || waiting.subject || '".', rt.created_by,
              jsonb_build_array(jsonb_build_object('kind', 'person', 'id', rt.created_by)), budget, rt.id, 'brain_curation', clock_timestamp())
      returning id into run;
      update knowledge_signals set curation_run_id = run, attempts = attempts + 1, updated_at = clock_timestamp() where id = waiting.id;
    end loop;
  else
    insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                            requester_chain, budget_micros, done_when, routine_id)
    values (rt.partner_id, rt.enterprise_id, rt.organization_id, rt.workspace_id, rt.environment, rt.agent_id, rt.task, rt.created_by,
            jsonb_build_array(jsonb_build_object('kind', 'person', 'id', rt.created_by)), budget, rt.done_when, rt.id)
    returning id into run;
  end if;
  update agent_routines set next_run_at = next where id = rt.id;
  -- Noite sem sinal nenhum não vira registro.
  if run is not null then
    insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                           target_type, target_id, data)
    values (rt.partner_id, rt.enterprise_id, rt.organization_id, rt.workspace_id, rt.environment, rt.agent_id, 'agent', 'routine.fired',
            'agent_routine', rt.id, jsonb_build_object('runId', run));
  end if;
  return run;
end
$$;
