-- 0003 · Identidade e acesso (spec 003): tabelas do Better Auth com nomes nossos, papel do serviço de auth,
-- 2FA exigível pela organização, papel owner (até a spec 004) e auditoria de segurança.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'wwa_auth') then
    create role wwa_auth nologin nobypassrls;
  end if;
end
$$;

-- Pessoa: campos que o auth precisa.
alter table users
  add column email_verified boolean not null default false,
  add column image text,
  add column updated_at timestamptz not null default now(),
  add column two_factor_enabled boolean not null default false;

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sessions_user on sessions (user_id);

create table accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  account_id text not null,
  provider_id text not null,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, account_id)
);
create index accounts_user on accounts (user_id);

create table verifications (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index verifications_identifier on verifications (identifier);

create table two_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  secret text not null,
  backup_codes text not null,
  verified boolean default true,
  failed_verification_count integer default 0,
  locked_until timestamptz
);
create index two_factors_user on two_factors (user_id);

create table passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  name text,
  public_key text not null,
  credential_id text not null unique,
  counter integer not null,
  device_type text not null,
  backed_up boolean not null,
  transports text,
  aaguid text,
  created_at timestamptz default now()
);
create index passkeys_user on passkeys (user_id);

-- Eventos de segurança da pessoa (2FA, passkeys, sessões): o auth grava, a pessoa lê os próprios.
create table security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  data jsonb not null default '{}'::jsonb
);
create index security_events_user on security_events (user_id, at desc);

-- Organização: 2FA obrigatório e quem administra (owner) até as funções da spec 004.
alter table organizations add column require_two_factor boolean not null default false;
alter table organization_members
  add column role text not null default 'member' check (role in ('owner', 'member'));

create function wwa_is_owner(org uuid) returns boolean
language sql stable
as $$
  select exists (
    select 1 from organization_members m
    where m.organization_id = org and m.user_id = wwa_ctx_uuid('user_id') and m.role = 'owner'
  )
$$;

create table organization_audit_log (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  actor_id uuid not null,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_type text not null,
  target_id uuid not null,
  at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb,
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id)
);
create index organization_audit_log_by_org on organization_audit_log (organization_id, at desc);

-- RLS -------------------------------------------------------------------------------------------------------------------

-- O serviço de auth lê e grava pessoas sem contexto de tenant (login por e-mail); a política users_self continua para a API.
create policy users_auth on users for all to wwa_auth using (true) with check (true);

alter table sessions enable row level security;
alter table sessions force row level security;
create policy sessions_auth on sessions for all to wwa_auth using (true) with check (true);

alter table accounts enable row level security;
alter table accounts force row level security;
create policy accounts_auth on accounts for all to wwa_auth using (true) with check (true);

alter table verifications enable row level security;
alter table verifications force row level security;
create policy verifications_auth on verifications for all to wwa_auth using (true) with check (true);

alter table two_factors enable row level security;
alter table two_factors force row level security;
create policy two_factors_auth on two_factors for all to wwa_auth using (true) with check (true);

alter table passkeys enable row level security;
alter table passkeys force row level security;
create policy passkeys_auth on passkeys for all to wwa_auth using (true) with check (true);

alter table security_events enable row level security;
alter table security_events force row level security;
create policy security_events_self on security_events for select using (user_id = wwa_ctx_uuid('user_id'));
create policy security_events_auth on security_events for insert to wwa_auth with check (true);

create policy organizations_owner_update on organizations for update
  using (wwa_is_owner(id)) with check (wwa_is_owner(id));

alter table organization_audit_log enable row level security;
alter table organization_audit_log force row level security;
create policy organization_audit_log_tenant on organization_audit_log for all
  using (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_owner(organization_id));

-- Privilégios -----------------------------------------------------------------------------------------------------------

grant usage on schema public to wwa_auth;
grant select, insert, update on users to wwa_auth;
grant select, insert, update, delete on sessions, accounts, verifications, two_factors, passkeys to wwa_auth;
grant insert on security_events to wwa_auth;
grant select on security_events to wwa_app;
grant execute on function wwa_is_owner(uuid) to wwa_app;
grant update (require_two_factor) on organizations to wwa_app;
grant select, insert on organization_audit_log to wwa_app;
