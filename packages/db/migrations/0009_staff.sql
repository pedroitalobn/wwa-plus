-- 0009 · Backoffice: staff da plataforma, auditoria do staff e impersonação somente leitura (spec 008, fase E2-007).
-- A aplicação continua sem BYPASSRLS: toda leitura entre tenants passa por funções do papel wwa_owner que conferem o staff do contexto.

create table staff_members (
  user_id uuid primary key references users (id) on delete cascade,
  role text not null check (role in ('super_admin', 'support', 'finance')),
  created_at timestamptz not null default now()
);

create table staff_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references users (id),
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_type text not null,
  target_id uuid,
  reason text,
  data jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index staff_audit_log_by_at on staff_audit_log (at desc);

create table impersonation_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  staff_user_id uuid not null references users (id),
  reason text not null check (char_length(reason) between 10 and 500),
  read_only boolean not null default true check (read_only),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > started_at and expires_at <= started_at + interval '60 minutes')
);
create index impersonation_sessions_active on impersonation_sessions (organization_id, expires_at);

-- Membros da organização veem os acessos de suporte a ela (o aviso no app); ninguém escreve direto: só as funções abaixo.
alter table impersonation_sessions enable row level security;
alter table impersonation_sessions force row level security;
create policy impersonation_sessions_member on impersonation_sessions for select to wwa_app
  using (wwa_is_member(organization_id));
create policy impersonation_sessions_owner on impersonation_sessions for all to wwa_owner using (true) with check (true);
grant select on impersonation_sessions to wwa_app;

-- O papel wwa_owner lê o que o backoffice mostra.
alter table staff_members enable row level security;
alter table staff_members force row level security;
create policy staff_members_owner on staff_members for select to wwa_owner using (true);
alter table staff_audit_log enable row level security;
alter table staff_audit_log force row level security;
create policy staff_audit_log_owner on staff_audit_log for all to wwa_owner using (true) with check (true);
create policy enterprises_owner on enterprises for select to wwa_owner using (true);
create policy workspaces_owner on workspaces for select to wwa_owner using (true);
create policy billing_accounts_owner on billing_accounts for select to wwa_owner using (true);
create policy organization_audit_log_owner on organization_audit_log for all to wwa_owner using (true) with check (true);
grant select on staff_members, enterprises, workspaces, billing_accounts to wwa_owner;
grant select, insert on staff_audit_log, organization_audit_log, impersonation_sessions to wwa_owner;

-- Papel de staff da pessoa do contexto (null se não é staff).
create function wwa_staff_role() returns text
language sql stable security definer set search_path = public
as $$ select role from staff_members where user_id = wwa_ctx_uuid('user_id') $$;
alter function wwa_staff_role() owner to wwa_owner;
grant execute on function wwa_staff_role() to wwa_app;

create function wwa_require_staff(allowed text[]) returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  r text := (select role from staff_members where user_id = wwa_ctx_uuid('user_id'));
begin
  if r is null or not (r = any(allowed)) then
    raise exception 'staff sem permissão' using errcode = '42501';
  end if;
  return r;
end
$$;
alter function wwa_require_staff(text[]) owner to wwa_owner;

-- Lista de organizações (todo staff), com busca por nome da organização ou da enterprise.
create function wwa_staff_organizations(search text)
returns table (
  id uuid, name text, slug text, country text, enterprise_name text, plan_key text,
  people bigint, workspaces bigint
)
language plpgsql stable security definer set search_path = public
as $$
begin
  perform wwa_require_staff(array['super_admin', 'support', 'finance']);
  return query
    select o.id, o.name, o.slug, o.country::text, e.name, coalesce(b.plan_key, 'free'),
           (select count(*) from organization_members m where m.organization_id = o.id),
           (select count(*) from workspaces w where w.organization_id = o.id and w.archived_at is null)
      from organizations o
      join enterprises e on e.id = o.enterprise_id
      left join billing_accounts b on b.organization_id = o.id
     where search is null or search = ''
        or o.name ilike '%' || search || '%' or e.name ilike '%' || search || '%'
     order by o.name, o.id
     limit 200;
end
$$;
alter function wwa_staff_organizations(text) owner to wwa_owner;
grant execute on function wwa_staff_organizations(text) to wwa_app;

-- Abre a impersonação somente leitura: motivo, prazo, auditoria do staff e da organização (o cliente vê).
create function wwa_staff_impersonate(org uuid, why text, minutes integer)
returns table (session_id uuid, expires_at timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  new_id uuid;
  new_expiry timestamptz := now() + make_interval(mins => minutes);
  o record;
begin
  perform wwa_require_staff(array['super_admin', 'support']);
  select id, partner_id, enterprise_id into o from organizations where id = org;
  if o.id is null then raise exception 'organização não encontrada' using errcode = 'P0002'; end if;
  insert into impersonation_sessions (organization_id, staff_user_id, reason, expires_at)
  values (org, wwa_ctx_uuid('user_id'), why, new_expiry)
  returning id into new_id;
  insert into staff_audit_log (actor_id, action, target_type, target_id, reason, data)
  values (wwa_ctx_uuid('user_id'), 'support.impersonation_started', 'organization', org, why,
          jsonb_build_object('minutes', minutes, 'session', new_id));
  insert into organization_audit_log (partner_id, enterprise_id, organization_id, actor_id, action, target_type, target_id, data)
  values (o.partner_id, o.enterprise_id, org, wwa_ctx_uuid('user_id'), 'support.impersonation_started', 'organization', org,
          jsonb_build_object('reason', why, 'minutes', minutes, 'readOnly', true));
  return query select new_id, new_expiry;
end
$$;
alter function wwa_staff_impersonate(uuid, text, integer) owner to wwa_owner;
grant execute on function wwa_staff_impersonate(uuid, text, integer) to wwa_app;

-- Visão somente leitura da organização, só com impersonação ativa do staff do contexto.
create function wwa_staff_org_view(org uuid) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  s record;
begin
  perform wwa_require_staff(array['super_admin', 'support']);
  select reason, expires_at into s from impersonation_sessions
   where organization_id = org and staff_user_id = wwa_ctx_uuid('user_id') and expires_at > now()
   order by expires_at desc limit 1;
  if s.expires_at is null then raise exception 'sem impersonação ativa' using errcode = '42501'; end if;
  return jsonb_build_object(
    'organization', (select jsonb_build_object('id', o.id, 'name', o.name, 'country', o.country::text,
                                               'enterprise', (select name from enterprises e where e.id = o.enterprise_id))
                       from organizations o where o.id = org),
    'expiresAt', s.expires_at,
    'reason', s.reason,
    'plan', coalesce((select plan_key from billing_accounts where organization_id = org), 'free'),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'slug', w.slug) order by w.name)
                              from workspaces w where w.organization_id = org and w.archived_at is null), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('name', u.name, 'email', u.email, 'role', m.role) order by u.name)
                          from organization_members m join users u on u.id = m.user_id where m.organization_id = org), '[]'::jsonb),
    'audit', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
                         select jsonb_build_object('action', a.action, 'at', a.at) as x from organization_audit_log a
                          where a.organization_id = org order by a.at desc limit 20) t), '[]'::jsonb)
  );
end
$$;
alter function wwa_staff_org_view(uuid) owner to wwa_owner;
grant execute on function wwa_staff_org_view(uuid) to wwa_app;

-- Auditoria do staff: só super admin.
create function wwa_staff_audit(max_rows integer)
returns table (id uuid, actor_name text, action text, target_id uuid, reason text, at timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  perform wwa_require_staff(array['super_admin']);
  return query
    select a.id, u.name, a.action, a.target_id, a.reason, a.at
      from staff_audit_log a join users u on u.id = a.actor_id
     order by a.at desc limit least(greatest(max_rows, 1), 200);
end
$$;
alter function wwa_staff_audit(integer) owner to wwa_owner;
grant execute on function wwa_staff_audit(integer) to wwa_app;
