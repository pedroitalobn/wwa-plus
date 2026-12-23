-- 0035 · Cérebro da empresa (specs 097 e 101, fase E3-005). A página de cada entidade é a do Mapa Vivo (0023); aqui entram as fontes, o
-- texto delas em trechos, as leituras (uma execução por parte) e o recibo de cada fato: fonte, parte e a frase exata.

-- Sem acento e em minúsculas, como `fold` no núcleo. As duas caixas vão na lista porque `lower` pode ignorar acento conforme o servidor.
create function wwa_fold(value text) returns text
language sql immutable strict parallel safe
as $$
  select lower(translate(value, 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ', 'aaaaaaeeeeiiiiooooouuuucnyyAAAAAAEEEEIIIIOOOOOUUUUCNY'));
$$;
-- "Loja Azul Ltda." e "loja azul" são a mesma entidade; como `nameKey` no núcleo.
create function wwa_name_key(value text) returns text
language sql immutable strict parallel safe
as $$
  select coalesce(
    nullif(regexp_replace(trim(regexp_replace(wwa_fold(value), '[^a-z0-9]+', ' ', 'g')), ' (ltda|me|epp|eireli|s a|sa|inc|llc|ltd|sl|srl)$', ''), ''),
    lower(trim(value)));
$$;
create function wwa_search_text(value text) returns tsvector
language sql immutable strict parallel safe
as $$
  select to_tsvector('simple'::regconfig, regexp_replace(wwa_fold(value), '[[:punct:]]+', ' ', 'g'));
$$;

alter table map_entities drop constraint map_entities_kind_check;
alter table map_entities add constraint map_entities_kind_check check (kind in ('cliente', 'produto', 'contrato', 'processo', 'pessoa', 'fornecedor', 'politica'));
alter table map_entities add column search tsvector generated always as (wwa_search_text(name)) stored;
create index map_entities_search on map_entities using gin (search);
create index map_entities_key on map_entities (workspace_id, environment, kind, wwa_name_key(name));

-- `document`: veio de uma fonte (source_id é a primeira). `withdrawn`: a fonte que sustentava saiu.
alter table map_facts drop constraint map_facts_status_check, drop constraint map_facts_source_kind_check;
alter table map_facts add constraint map_facts_status_check check (status in ('accepted', 'proposed', 'rejected', 'withdrawn')),
                      add constraint map_facts_source_kind_check check (source_kind in ('person', 'agent', 'document'));
alter table map_facts add column search tsvector generated always as (wwa_search_text(text)) stored;
create index map_facts_search on map_facts using gin (search);
create index map_facts_by_entity on map_facts (entity_id);
alter table map_links drop constraint map_links_status_check, drop constraint map_links_source_kind_check;
alter table map_links add constraint map_links_status_check check (status in ('accepted', 'proposed', 'rejected', 'withdrawn')),
                      add constraint map_links_source_kind_check check (source_kind in ('person', 'agent', 'document'));

create table brain_sources (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  kind text not null check (kind in ('file', 'text', 'web')),
  name text not null check (char_length(name) between 1 and 200),
  url text check (char_length(url) <= 2048),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  characters integer not null check (characters > 0),
  parts integer not null check (parts between 1 and 200),
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create unique index brain_sources_once on brain_sources (workspace_id, environment, sha256) where deleted_at is null;

create table brain_passages (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  source_id uuid not null,
  part integer not null check (part >= 1),
  position integer not null check (position >= 1),
  heading text check (char_length(heading) <= 200),
  content text not null check (char_length(content) between 1 and 4000),
  search tsvector generated always as (wwa_search_text(coalesce(heading, '') || ' ' || content)) stored,
  unique (source_id, position),
  foreign key (source_id, organization_id) references brain_sources (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index brain_passages_search on brain_passages using gin (search);

-- Quem lê cada parte. Uma releitura cria outra execução; vale a mais nova.
create table brain_readings (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  source_id uuid not null,
  part integer not null check (part >= 1),
  run_id uuid not null unique references agent_runs (id),
  created_at timestamptz not null default now(),
  foreign key (source_id, organization_id) references brain_sources (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index brain_readings_by_source on brain_readings (source_id, part, created_at desc);

create table brain_receipts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  fact_id uuid references map_facts (id),
  link_id uuid references map_links (id),
  source_id uuid not null,
  part integer not null check (part >= 1),
  quote text not null check (char_length(quote) between 1 and 600),
  run_id uuid references agent_runs (id),
  created_at timestamptz not null default now(),
  check ((fact_id is null) <> (link_id is null)),
  foreign key (source_id, organization_id) references brain_sources (id, organization_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create unique index brain_receipts_fact on brain_receipts (fact_id, source_id, part) where fact_id is not null;
create unique index brain_receipts_link on brain_receipts (link_id, source_id, part) where link_id is not null;
create index brain_receipts_by_source on brain_receipts (source_id);

create table brain_settings (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  curator_agent_id uuid not null references agents (id),
  updated_at timestamptz not null default now(),
  unique (workspace_id, environment),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table brain_sources enable row level security;
alter table brain_sources force row level security;
create policy brain_sources_tenant on brain_sources for all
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
create policy brain_sources_owner on brain_sources for all to wwa_owner using (true) with check (true);

alter table brain_passages enable row level security;
alter table brain_passages force row level security;
create policy brain_passages_tenant on brain_passages for all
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
create policy brain_passages_owner on brain_passages for all to wwa_owner using (true) with check (true);

alter table brain_readings enable row level security;
alter table brain_readings force row level security;
create policy brain_readings_tenant on brain_readings for all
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
create policy brain_readings_owner on brain_readings for all to wwa_owner using (true) with check (true);

alter table brain_receipts enable row level security;
alter table brain_receipts force row level security;
create policy brain_receipts_tenant on brain_receipts for all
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
create policy brain_receipts_owner on brain_receipts for all to wwa_owner using (true) with check (true);

alter table brain_settings enable row level security;
alter table brain_settings force row level security;
create policy brain_settings_tenant on brain_settings for all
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
create policy brain_settings_owner on brain_settings for all to wwa_owner using (true) with check (true);

grant select, insert, update on brain_sources, brain_settings to wwa_app;
-- Retirar uma fonte apaga o texto e os recibos de verdade; o registro da fonte fica para a auditoria.
grant select, insert, delete on brain_passages, brain_receipts to wwa_app;
grant select, insert on brain_readings to wwa_app;
-- O `update` é o que a trava `for share` exige: a retirada espera a gravação em curso.
grant select, update on brain_sources to wwa_owner;
grant select on brain_passages, brain_readings to wwa_owner;
grant select, insert on brain_receipts to wwa_owner;
grant update on map_facts, map_links to wwa_owner;

-- `brain_reading`: a execução só alcança as ferramentas de leitura do Cérebro (o texto lido é de terceiros).
alter table agent_runs add column purpose text not null default 'task' check (purpose in ('task', 'brain_reading'));

drop function wwa_run_claim(text, integer);
create function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint, done_when jsonb,
  history jsonb, requester_chain jsonb,
  partner_id uuid, enterprise_id uuid, organization_id uuid, workspace_id uuid, environment environment, created_by uuid,
  agent_id uuid, area text, work text, autonomy text, purpose text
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
            a.id, a.area, a.work, a.autonomy, r.purpose
$$;
alter function wwa_run_claim(text, integer) owner to wwa_owner;
grant execute on function wwa_run_claim(text, integer) to wwa_app;

-- A página de uma entidade: a que já existe com o mesmo tipo e nome (sem acento, caixa ou "Ltda"), ou uma nova.
create function wwa_brain_entity(r agent_runs, entity_kind text, entity_name text) returns uuid
language plpgsql volatile set search_path = public
as $$
declare
  found_id uuid;
begin
  select id into found_id from map_entities
   where workspace_id = r.workspace_id and environment = r.environment and kind = entity_kind
     and wwa_name_key(name) = wwa_name_key(entity_name) order by created_at, id limit 1;
  if found_id is null then
    insert into map_entities (partner_id, enterprise_id, organization_id, workspace_id, environment, kind, name)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity_kind, entity_name)
    on conflict do nothing returning id into found_id;
    -- Outra transação criou a mesma página agora.
    if found_id is null then
      select id into found_id from map_entities
       where workspace_id = r.workspace_id and environment = r.environment and kind = entity_kind and lower(name) = lower(entity_name);
    end if;
  end if;
  return found_id;
end
$$;
revoke all on function wwa_brain_entity(agent_runs, text, text) from public;
grant execute on function wwa_brain_entity(agent_runs, text, text) to wwa_owner;

create or replace function wwa_run_map_propose(run uuid, token bigint, entity_kind text, entity_name text, fact text, relation text,
                                    target_kind text, target_name text) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  entity uuid;
  target uuid;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  if entity_kind not in ('cliente', 'produto', 'contrato', 'processo', 'pessoa', 'fornecedor', 'politica') or char_length(trim(entity_name)) not between 1 and 120
     or (target_kind is not null and target_kind not in ('cliente', 'produto', 'contrato', 'processo', 'pessoa', 'fornecedor', 'politica')) then
    return jsonb_build_object('status', 'invalid');
  end if;
  entity := wwa_brain_entity(r, entity_kind, trim(entity_name));
  if fact is not null and char_length(trim(fact)) between 1 and 500 then
    insert into map_facts (partner_id, enterprise_id, organization_id, workspace_id, environment, entity_id, text, status, source_kind,
                           source_id, run_id)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity, trim(fact), 'proposed', 'agent',
            r.agent_id, r.id);
  end if;
  if relation is not null and target_kind is not null and char_length(trim(coalesce(target_name, ''))) between 1 and 120 then
    target := wwa_brain_entity(r, target_kind, trim(target_name));
    if target <> entity then
      insert into map_links (partner_id, enterprise_id, organization_id, workspace_id, environment, from_id, to_id, relation, status,
                             source_kind, source_id, run_id)
      values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity, target,
              left(trim(relation), 80), 'proposed', 'agent', r.agent_id, r.id)
      on conflict do nothing;
    end if;
  end if;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'map.proposed',
          'map_entity', entity, jsonb_build_object('runId', r.id));
  return jsonb_build_object('status', 'ok', 'entityId', entity);
end
$$;

-- Candidatos para a busca: páginas e trechos que têm alguma das palavras, com os recibos. A escolha é da função `recall`, no núcleo.
-- Roda com o papel de quem chama: na API vale o RLS da pessoa.
create function wwa_brain_candidates(ws uuid, env environment, terms text[]) returns jsonb
language plpgsql stable set search_path = public
as $$
declare
  q tsquery := (select string_agg(quote_literal(t) || ':*', ' | ') from unnest(terms) t)::tsquery;
begin
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'pages', (select count(*) from map_entities where workspace_id = ws and environment = env),
      'passages', (select count(*) from brain_passages where workspace_id = ws and environment = env),
      'sources', (select count(*) from brain_sources where workspace_id = ws and environment = env and deleted_at is null),
      'characters', (select coalesce(sum(characters), 0) from brain_sources
                      where workspace_id = ws and environment = env and deleted_at is null)),
    'pages', coalesce((
      with hit as (
        select e.id, 3 * ts_rank(e.search, q) as score from map_entities e
         where e.workspace_id = ws and e.environment = env and e.search @@ q
        union all
        select f.entity_id, ts_rank(f.search, q) from map_facts f
         where f.workspace_id = ws and f.environment = env and f.status = 'accepted' and f.search @@ q
      ), top as (select id, sum(score) as score from hit group by id order by 2 desc, 1 limit 40)
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'kind', e.kind, 'name', e.name,
               'facts', coalesce((
                 select jsonb_agg(jsonb_build_object('text', f.text, 'sources', coalesce((
                          select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'part', c.part) order by c.created_at, c.id)
                            from brain_receipts c join brain_sources s on s.id = c.source_id where c.fact_id = f.id), '[]'::jsonb))
                          order by f.created_at, f.id)
                   from (select * from map_facts x where x.entity_id = e.id and x.status = 'accepted' order by x.created_at, x.id limit 200) f),
                 '[]'::jsonb),
               'links', coalesce((
                 select jsonb_agg(jsonb_build_object('relation', l.relation, 'outgoing', l.from_id = e.id,
                                                     'id', o.id, 'kind', o.kind, 'name', o.name) order by l.created_at, l.id)
                   from map_links l join map_entities o on o.id = case when l.from_id = e.id then l.to_id else l.from_id end
                  where (l.from_id = e.id or l.to_id = e.id) and l.status = 'accepted'), '[]'::jsonb))
             order by top.score desc, e.id)
        from top join map_entities e on e.id = top.id), '[]'::jsonb),
    'found', coalesce((
      select jsonb_agg(jsonb_build_object('sourceId', p.source_id, 'source', s.name, 'part', p.part, 'position', p.position,
                                          'heading', p.heading, 'content', p.content) order by p.score desc, p.source_id, p.position)
        from (select x.*, ts_rank_cd(x.search, q) as score from brain_passages x
               where x.workspace_id = ws and x.environment = env and x.search @@ q order by score desc, x.source_id, x.position limit 40) p
        join brain_sources s on s.id = p.source_id), '[]'::jsonb));
end
$$;
revoke all on function wwa_brain_candidates(uuid, environment, text[]) from public;
grant execute on function wwa_brain_candidates(uuid, environment, text[]) to wwa_app, wwa_owner;

-- A parte que esta execução deve ler, com as páginas que já existem e aparecem nela. Nulo se a fonte saiu ou a execução não é de leitura.
create function wwa_run_brain_part(run uuid, token bigint) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  body text;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  select string_agg(case when p.heading is null then p.content else '## ' || p.heading || E'\n' || p.content end, E'\n\n' order by p.position)
    into body
    from brain_readings b join brain_sources s on s.id = b.source_id and s.deleted_at is null
    join brain_passages p on p.source_id = b.source_id and p.part = b.part
   where b.run_id = r.id;
  if body is null then
    return null;
  end if;
  return (select jsonb_build_object('source', s.name, 'part', b.part, 'parts', s.parts, 'content', body,
            'known', coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'name', k.name) order by k.name)
                                 from (select e.kind, e.name from map_entities e
                                        where e.workspace_id = r.workspace_id and e.environment = r.environment
                                          and position(wwa_fold(e.name) in wwa_fold(body)) > 0 order by e.name limit 100) k), '[]'::jsonb))
            from brain_readings b join brain_sources s on s.id = b.source_id where b.run_id = r.id);
end
$$;
alter function wwa_run_brain_part(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_brain_part(uuid, bigint) to wwa_app;

-- Grava o que o Curador leu; as citações já foram conferidas no núcleo. Fato igual ganha mais um recibo; o que uma pessoa recusou não volta.
create function wwa_run_brain_write(run uuid, token bigint, entries jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  src uuid;
  part_no integer;
  entry jsonb;
  item jsonb;
  entity uuid;
  target uuid;
  row_id uuid;
  row_status text;
  facts integer := 0;
  links integer := 0;
  pages uuid[] := '{}';
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  select b.source_id, b.part into src, part_no
    from brain_readings b join brain_sources s on s.id = b.source_id and s.deleted_at is null where b.run_id = r.id for share of s;
  if src is null then
    return jsonb_build_object('status', 'gone');
  end if;
  -- Duas partes ao mesmo tempo não criam a mesma página duas vezes.
  perform pg_advisory_xact_lock(hashtextextended(r.workspace_id::text || r.environment::text, 35));
  -- `clock_timestamp()`: tudo nasce na mesma transação, e a página segue a ordem do documento.
  for entry in select * from jsonb_array_elements(entries) loop
    entity := wwa_brain_entity(r, entry->>'kind', entry->>'name');
    pages := pages || entity;
    for item in select * from jsonb_array_elements(entry->'facts') loop
      select id, status into row_id, row_status from map_facts
       where entity_id = entity and wwa_fold(text) = wwa_fold(item->>'text') order by (status = 'rejected') desc, created_at limit 1;
      continue when row_status = 'rejected' and row_id is not null;
      if row_id is null then
        insert into map_facts (partner_id, enterprise_id, organization_id, workspace_id, environment, entity_id, text, status, source_kind,
                               source_id, run_id, created_at)
        values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity, item->>'text', 'accepted',
                'document', src, r.id, clock_timestamp())
        returning id into row_id;
        facts := facts + 1;
      elsif row_status <> 'accepted' then
        update map_facts set status = 'accepted', source_kind = 'document', source_id = src, run_id = r.id where id = row_id;
        facts := facts + 1;
      end if;
      insert into brain_receipts (partner_id, enterprise_id, organization_id, workspace_id, environment, fact_id, source_id, part, quote, run_id,
                                  created_at)
      values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, row_id, src, part_no, item->>'quote', r.id,
              clock_timestamp())
      on conflict do nothing;
    end loop;
    for item in select * from jsonb_array_elements(entry->'links') loop
      target := wwa_brain_entity(r, item->>'kind', item->>'name');
      continue when target = entity;
      pages := pages || target;
      select id, status into row_id, row_status from map_links
       where from_id = entity and to_id = target and wwa_fold(relation) = wwa_fold(item->>'relation')
       order by (status = 'rejected') desc, created_at limit 1;
      continue when row_status = 'rejected' and row_id is not null;
      if row_id is null then
        insert into map_links (partner_id, enterprise_id, organization_id, workspace_id, environment, from_id, to_id, relation, status,
                               source_kind, source_id, run_id, created_at)
        values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, entity, target, item->>'relation',
                'accepted', 'document', src, r.id, clock_timestamp())
        returning id into row_id;
        links := links + 1;
      elsif row_status <> 'accepted' then
        update map_links set status = 'accepted', source_kind = 'document', source_id = src, run_id = r.id where id = row_id;
        links := links + 1;
      end if;
      insert into brain_receipts (partner_id, enterprise_id, organization_id, workspace_id, environment, link_id, source_id, part, quote, run_id,
                                  created_at)
      values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, row_id, src, part_no, item->>'quote', r.id,
              clock_timestamp())
      on conflict do nothing;
    end loop;
  end loop;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent', 'brain.written',
          'brain_source', src, jsonb_build_object('runId', r.id, 'part', part_no, 'facts', facts, 'links', links));
  return jsonb_build_object('status', 'ok', 'facts', facts, 'links', links,
                            'pages', (select count(distinct p) from unnest(pages) p));
end
$$;
alter function wwa_run_brain_write(uuid, bigint, jsonb) owner to wwa_owner;
grant execute on function wwa_run_brain_write(uuid, bigint, jsonb) to wwa_app;

create function wwa_run_brain_search(run uuid, token bigint, terms text[]) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return wwa_brain_candidates(r.workspace_id, r.environment, terms);
end
$$;
alter function wwa_run_brain_search(uuid, bigint, text[]) owner to wwa_owner;
grant execute on function wwa_run_brain_search(uuid, bigint, text[]) to wwa_app;

-- O mapa curto que vai no fim das instruções: quantas páginas de cada tipo e as que mais têm fatos.
create function wwa_run_brain_router(run uuid, token bigint) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> token or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return jsonb_build_object(
    'sources', (select count(*) from brain_sources s
                 where s.workspace_id = r.workspace_id and s.environment = r.environment and s.deleted_at is null),
    'kinds', coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'pages', k.n, 'names', k.names) order by k.n desc, k.kind)
      from (select kind, count(*) as n, (array_agg(name order by facts desc, name))[1:8] as names
              from (select e.kind, e.name, (select count(*) from map_facts f where f.entity_id = e.id and f.status = 'accepted') as facts
                      from map_entities e where e.workspace_id = r.workspace_id and e.environment = r.environment) x
             where facts > 0 group by kind) k), '[]'::jsonb));
end
$$;
alter function wwa_run_brain_router(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_brain_router(uuid, bigint) to wwa_app;
