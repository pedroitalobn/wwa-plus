-- 0034 · Servidor MCP do WWA+ (spec 116, fase E2-006): clientes que se registram sozinhos, pedidos de acesso, conexões aprovadas por uma
-- pessoa, tokens (só o hash), ações que esperam uma decisão e a parada de agentes.

-- Cliente OAuth público (registro dinâmico). Existe antes de haver pessoa ou organização, por isso não tem tenant.
create table oauth_clients (
  id text primary key check (char_length(id) between 8 and 80),
  name text not null check (char_length(name) between 1 and 80),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 10),
  created_at timestamptz not null default now()
);
grant select, insert on oauth_clients to wwa_app;
grant select on oauth_clients to wwa_owner;

-- Conexão aprovada: age como a pessoa que aprovou, presa a um workspace e ambiente, no nível escolhido.
create table client_connections (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  client_id text references oauth_clients (id),
  kind text not null check (kind in ('oauth', 'pairing')),
  name text not null check (char_length(name) between 1 and 80),
  access text not null check (access in ('read', 'operate', 'manage')),
  toolsets text[] not null check (cardinality(toolsets) between 1 and 20),
  allow_cleanup boolean not null default false,
  locale text not null check (char_length(locale) between 2 and 10),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  -- Nulo até o cliente buscar a credencial.
  connected_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  unique (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id),
  foreign key (organization_id, created_by) references organization_members (organization_id, user_id) on delete cascade
);
create index client_connections_by_workspace on client_connections (workspace_id, environment, created_at desc);
alter table client_connections enable row level security;
alter table client_connections force row level security;
create policy client_connections_tenant on client_connections for all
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
create policy client_connections_owner on client_connections for all to wwa_owner using (true) with check (true);
grant select, insert, update on client_connections to wwa_app;
grant select, update on client_connections to wwa_owner;

-- Pedido de acesso em andamento: o do navegador (código com PKCE) ou o do terminal (código de pareamento). Vale 10 minutos.
create table client_grants (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('oauth', 'pairing')),
  client_id text references oauth_clients (id),
  client_name text not null check (char_length(client_name) between 1 and 80),
  redirect_uri text,
  code_challenge text,
  state text,
  user_code_hash text unique check (user_code_hash ~ '^[0-9a-f]{64}$'),
  device_code_hash text unique check (device_code_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'used')),
  connection_id uuid references client_connections (id) on delete cascade,
  code_hash text unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  polled_at timestamptz,
  check ((kind = 'oauth') = (redirect_uri is not null and code_challenge is not null and client_id is not null)),
  check ((kind = 'pairing') = (user_code_hash is not null and device_code_hash is not null))
);
create index client_grants_expired on client_grants (expires_at);
grant select, insert, update, delete on client_grants to wwa_app;
grant select, update on client_grants to wwa_owner;

-- Tokens: a aplicação só mexe neles pelas funções abaixo.
create table client_tokens (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  connection_id uuid not null references client_connections (id) on delete cascade,
  kind text not null check (kind in ('access', 'refresh')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index client_tokens_by_connection on client_tokens (connection_id);
grant select, insert, update, delete on client_tokens to wwa_owner;

-- Ação pedida por um cliente que só roda se uma pessoa aprovar.
create table client_requests (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  connection_id uuid,
  api_key_id uuid,
  tool text not null check (char_length(tool) between 1 and 80),
  arguments jsonb not null check (jsonb_typeof(arguments) = 'object'),
  -- Partes da frase que a pessoa lê (nome do agente, termo a esquecer), resolvidas na hora do pedido.
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'refused', 'done', 'failed')),
  requested_by uuid not null,
  decided_by uuid,
  decided_at timestamptz,
  finished_at timestamptz,
  outcome text check (char_length(outcome) <= 4000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  check ((connection_id is null) <> (api_key_id is null)),
  foreign key (connection_id, workspace_id) references client_connections (id, workspace_id) on delete cascade,
  foreign key (api_key_id, workspace_id) references api_keys (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index client_requests_by_workspace on client_requests (workspace_id, environment, created_at desc);
alter table client_requests enable row level security;
alter table client_requests force row level security;
create policy client_requests_tenant on client_requests for all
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
create policy client_requests_owner on client_requests for all to wwa_owner using (true) with check (true);
grant select, insert, update on client_requests to wwa_app;

-- Guarda um par de tokens. Interna: só as funções abaixo chamam.
create function wwa_client_store_tokens(connection uuid, access_hash text, access_until timestamptz, refresh_hash text, refresh_until timestamptz)
returns void
language sql volatile security definer set search_path = public
as $$
  delete from client_tokens where connection_id = connection and expires_at < now();
  insert into client_tokens (hash, connection_id, kind, expires_at)
  values (access_hash, connection, 'access', access_until), (refresh_hash, connection, 'refresh', refresh_until);
$$;
alter function wwa_client_store_tokens(uuid, text, timestamptz, text, timestamptz) owner to wwa_owner;
revoke all on function wwa_client_store_tokens(uuid, text, timestamptz, text, timestamptz) from public;

-- Troca o código de autorização pelos tokens, uma vez só. Código usado de novo é sinal de roubo: revoga a conexão.
create function wwa_client_redeem_code(code text, client text, redirect text, challenge text,
                                       access_hash text, access_until timestamptz, refresh_hash text, refresh_until timestamptz)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  g client_grants%rowtype;
begin
  select * into g from client_grants where code_hash = code for update;
  if g.id is null or g.client_id <> client then return false; end if;
  if g.status = 'used' then
    update client_connections set revoked_at = now() where id = g.connection_id and revoked_at is null;
    return false;
  end if;
  if g.status <> 'approved' or g.expires_at < now() or g.redirect_uri <> redirect or g.code_challenge <> challenge then
    return false;
  end if;
  update client_grants set status = 'used' where id = g.id;
  update client_connections set connected_at = now() where id = g.connection_id and revoked_at is null;
  if not found then return false; end if;
  perform wwa_client_store_tokens(g.connection_id, access_hash, access_until, refresh_hash, refresh_until);
  return true;
end
$$;
alter function wwa_client_redeem_code(text, text, text, text, text, timestamptz, text, timestamptz) owner to wwa_owner;
revoke all on function wwa_client_redeem_code(text, text, text, text, text, timestamptz, text, timestamptz) from public;
grant execute on function wwa_client_redeem_code(text, text, text, text, text, timestamptz, text, timestamptz) to wwa_app;

-- O terminal pergunta se já aprovaram; quando sim, recebe os tokens uma vez só.
create function wwa_client_redeem_device(device text, access_hash text, access_until timestamptz, refresh_hash text, refresh_until timestamptz)
returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  g client_grants%rowtype;
begin
  select * into g from client_grants where device_code_hash = device for update;
  if g.id is null or g.status = 'used' then return 'invalid'; end if;
  if g.expires_at < now() then return 'expired'; end if;
  if g.status = 'denied' then return 'denied'; end if;
  if g.status = 'pending' then
    update client_grants set polled_at = now() where id = g.id;
    return case when g.polled_at > now() - interval '3 seconds' then 'slow_down' else 'pending' end;
  end if;
  update client_grants set status = 'used' where id = g.id;
  update client_connections set connected_at = now() where id = g.connection_id and revoked_at is null;
  if not found then return 'denied'; end if;
  perform wwa_client_store_tokens(g.connection_id, access_hash, access_until, refresh_hash, refresh_until);
  return 'ok';
end
$$;
alter function wwa_client_redeem_device(text, text, timestamptz, text, timestamptz) owner to wwa_owner;
revoke all on function wwa_client_redeem_device(text, text, timestamptz, text, timestamptz) from public;
grant execute on function wwa_client_redeem_device(text, text, timestamptz, text, timestamptz) to wwa_app;

-- Renova. O token de renovação vale uma vez; usado de novo depois de 30 segundos (a folga de dois processos ao mesmo tempo), revoga tudo.
create function wwa_client_refresh(token text, client text, access_hash text, access_until timestamptz, refresh_hash text, refresh_until timestamptz)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  t client_tokens%rowtype;
  c client_connections%rowtype;
begin
  select * into t from client_tokens where hash = token and kind = 'refresh' for update;
  if t.hash is null or t.expires_at < now() then return false; end if;
  select * into c from client_connections where id = t.connection_id;
  if c.revoked_at is not null or c.client_id is distinct from client then return false; end if;
  if t.used_at < now() - interval '30 seconds' then
    update client_connections set revoked_at = now() where id = c.id;
    return false;
  end if;
  update client_tokens set used_at = coalesce(used_at, now()) where hash = token;
  perform wwa_client_store_tokens(c.id, access_hash, access_until, refresh_hash, refresh_until);
  return true;
end
$$;
alter function wwa_client_refresh(text, text, text, timestamptz, text, timestamptz) owner to wwa_owner;
revoke all on function wwa_client_refresh(text, text, text, timestamptz, text, timestamptz) from public;
grant execute on function wwa_client_refresh(text, text, text, timestamptz, text, timestamptz) to wwa_app;

-- O token chega antes de haver contexto: devolve só o que monta a identidade, de conexão ativa cuja pessoa ainda é membro.
create function wwa_client_token_lookup(token text)
returns table (id uuid, user_id uuid, organization_id uuid, workspace_id uuid, environment environment, name text, access text,
               toolsets text[], allow_cleanup boolean, locale text)
language plpgsql volatile security definer set search_path = public
as $$
#variable_conflict use_column
declare
  found_id uuid;
begin
  select c.id into found_id from client_tokens t join client_connections c on c.id = t.connection_id
   where t.hash = token and t.kind = 'access' and t.expires_at > now() and c.revoked_at is null
     and exists (select 1 from organization_members m where m.organization_id = c.organization_id and m.user_id = c.created_by);
  if found_id is null then return; end if;
  update client_connections u set last_used_at = now()
   where u.id = found_id and (u.last_used_at is null or u.last_used_at < now() - interval '1 minute');
  return query
    select c.id, c.created_by, c.organization_id, c.workspace_id, c.environment, c.name, c.access, c.toolsets, c.allow_cleanup, c.locale
      from client_connections c where c.id = found_id;
end
$$;
alter function wwa_client_token_lookup(text) owner to wwa_owner;
revoke all on function wwa_client_token_lookup(text) from public;
grant execute on function wwa_client_token_lookup(text) to wwa_app;

-- O cliente pede para esquecer a credencial (RFC 7009): a conexão inteira cai.
create function wwa_client_token_revoke(token text) returns void
language sql volatile security definer set search_path = public
as $$
  update client_connections set revoked_at = now()
   where revoked_at is null and id = (select connection_id from client_tokens where hash = token);
$$;
alter function wwa_client_token_revoke(text) owner to wwa_owner;
revoke all on function wwa_client_token_revoke(text) from public;
grant execute on function wwa_client_token_revoke(text) to wwa_app;

-- Parada de emergência: agente parado não começa execução nem rotina até uma pessoa retomar.
alter table agents add column paused_at timestamptz;
alter table agents add column paused_by uuid;

create or replace function wwa_run_claim(worker_name text, lease_seconds integer)
returns table (
  run_id uuid, token bigint, model text, instructions text, input text, max_steps integer, budget_micros bigint, done_when jsonb,
  history jsonb, requester_chain jsonb,
  partner_id uuid, enterprise_id uuid, organization_id uuid, workspace_id uuid, environment environment, created_by uuid,
  agent_id uuid, area text, work text, autonomy text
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
            a.id, a.area, a.work, a.autonomy
$$;

create or replace function wwa_routines_due(lim integer)
returns table (id uuid, kind text, at_time text, weekday integer, every_hours integer, timezone text, next_run_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select r.id, r.kind, r.at_time, r.weekday, r.every_hours, r.timezone, r.next_run_at
    from agent_routines r join agents a on a.id = r.agent_id
   where not r.paused and r.deleted_at is null and a.archived_at is null and a.paused_at is null and r.next_run_at <= now()
   order by r.next_run_at limit lim;
$$;
