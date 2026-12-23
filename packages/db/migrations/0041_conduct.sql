-- 0041 · Regras da empresa e Laboratório de conduta (specs 073 e 074, fase E6-004). Uma linha por versão, da organização inteira: vale em todo
-- workspace e ambiente. Há no máximo um rascunho, e a versão publicada não muda mais.

create table conduct_versions (
  organization_id uuid not null,
  version integer not null check (version >= 1),
  partner_id uuid not null,
  enterprise_id uuid not null,
  revision integer not null default 1 check (revision >= 1),
  rules jsonb not null check (jsonb_typeof(rules) = 'array'),
  -- O último resultado de cada situação de teste desta revisão.
  trials jsonb not null default '{}' check (jsonb_typeof(trials) = 'object'),
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_by uuid references users (id),
  published_at timestamptz,
  primary key (organization_id, version),
  check ((published_by is null) = (published_at is null)),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id)
);
create unique index conduct_versions_draft on conduct_versions (organization_id) where published_at is null;

alter table conduct_versions enable row level security;
alter table conduct_versions force row level security;
create policy conduct_versions_read on conduct_versions for select
  using (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));
create policy conduct_versions_add on conduct_versions for insert
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));
create policy conduct_versions_edit on conduct_versions for update
  using (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id) and published_at is null)
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));
create policy conduct_versions_owner on conduct_versions for select to wwa_owner using (true);
grant select, insert, update on conduct_versions to wwa_app;
grant select on conduct_versions to wwa_owner;

-- A regra que pediu a aprovação, para quem decide.
alter table run_approvals add column conduct jsonb check (jsonb_typeof(conduct) = 'object');

-- O trabalhador recebe as regras que valem junto com a execução.
drop function wwa_run_claim(text, integer);
create function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint, done_when jsonb,
  history jsonb, requester_chain jsonb,
  partner_id uuid, enterprise_id uuid, organization_id uuid, workspace_id uuid, environment environment, created_by uuid,
  agent_id uuid, area text, work text, autonomy text, purpose text, review_deliveries boolean, conduct jsonb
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
                                              where d.workspace_id = r.workspace_id and d.environment = r.environment), false),
            coalesce((select v.rules from conduct_versions v
                       where v.organization_id = r.organization_id and v.published_at is not null
                       order by v.version desc limit 1), '[]'::jsonb)
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

drop function wwa_run_request_approval(uuid, bigint, text, text, jsonb);
create function wwa_run_request_approval(run uuid, token bigint, call text, tool_name text, args jsonb, rule jsonb) returns uuid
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
  insert into run_approvals (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, call_id, tool, arguments,
                             conduct)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, call, tool_name, coalesce(args, '{}'), rule)
  on conflict (run_id, call_id) do nothing
  returning id into approval;
  if approval is not null then
    select coalesce(max(e.seq), 0) + 1 into next_seq from agent_run_events e where e.run_id = run;
    insert into agent_run_events (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id, seq, kind, data,
                                  lease_token)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, run, next_seq, 'approval_requested',
            jsonb_build_object('approvalId', approval, 'callId', call, 'tool', tool_name, 'arguments', coalesce(args, '{}'))
              || case when rule is null then '{}'::jsonb else jsonb_build_object('conduct', rule) end, token);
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
alter function wwa_run_request_approval(uuid, bigint, text, text, jsonb, jsonb) owner to wwa_owner;
grant execute on function wwa_run_request_approval(uuid, bigint, text, text, jsonb, jsonb) to wwa_app;
