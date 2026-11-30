-- 0001 · Tenancy: Parceiro → Enterprise → Organização → Workspace → ambiente (spec 002)
-- Migração congelada depois de aplicada: mudanças entram numa migração nova.

-- Papel da aplicação: sem login próprio (logins de ambiente entram nele), nunca ignora RLS.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'wwa_app') then
    create role wwa_app nologin nobypassrls;
  end if;
end
$$;

create type environment as enum ('live', 'test');

-- Contexto do pedido, gravado por transação com set_config(..., true).
create function wwa_ctx_uuid(name text) returns uuid
language sql stable
as $$ select nullif(current_setting('wwa.' || name, true), '')::uuid $$;

create function wwa_ctx_env() returns environment
language sql stable
as $$ select nullif(current_setting('wwa.environment', true), '')::environment $$;

-- Estrutura -------------------------------------------------------------------------------------------------------------

create table partners (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table enterprises (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners (id),
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (id, partner_id)
);

create table organizations (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null,
  partner_id uuid not null,
  slug text not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 120),
  country char(2) not null check (country ~ '^[A-Z]{2}$'),
  data_region text not null default 'br',
  created_at timestamptz not null default now(),
  foreign key (enterprise_id, partner_id) references enterprises (id, partner_id),
  unique (partner_id, slug),
  unique (id, enterprise_id, partner_id)
);

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  enterprise_id uuid not null,
  partner_id uuid not null,
  slug text not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 120),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id),
  unique (organization_id, slug),
  unique (id, organization_id, enterprise_id, partner_id)
);

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table organization_members (
  organization_id uuid not null references organizations (id),
  user_id uuid not null references users (id),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index organization_members_user on organization_members (user_id);

-- A pessoa do contexto é membro da organização? (filtrado pelo RLS de organization_members)
create function wwa_is_member(org uuid) returns boolean
language sql stable
as $$
  select exists (
    select 1 from organization_members m
    where m.organization_id = org and m.user_id = wwa_ctx_uuid('user_id')
  )
$$;

-- Negócio (molde: toda tabela de negócio segue este formato) --------------------------------------------------------------

create table notes (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 10000),
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create index notes_by_workspace on notes (workspace_id, environment, created_at desc);

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  actor_id uuid not null,
  actor_kind text not null check (actor_kind in ('person', 'agent')),
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_type text not null,
  target_id uuid not null,
  at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create index audit_log_by_workspace on audit_log (workspace_id, environment, at desc);

-- RLS -------------------------------------------------------------------------------------------------------------------

alter table partners enable row level security;
alter table partners force row level security;
create policy partners_visible on partners for select
  using (exists (select 1 from organizations o where o.partner_id = partners.id));

alter table enterprises enable row level security;
alter table enterprises force row level security;
create policy enterprises_visible on enterprises for select
  using (exists (select 1 from organizations o where o.enterprise_id = enterprises.id));

alter table organizations enable row level security;
alter table organizations force row level security;
create policy organizations_member on organizations for select
  using (wwa_is_member(id));

alter table workspaces enable row level security;
alter table workspaces force row level security;
create policy workspaces_member on workspaces for select
  using (wwa_is_member(organization_id));

alter table users enable row level security;
alter table users force row level security;
create policy users_self on users for select
  using (id = wwa_ctx_uuid('user_id'));

alter table organization_members enable row level security;
alter table organization_members force row level security;
create policy organization_members_self on organization_members for select
  using (user_id = wwa_ctx_uuid('user_id'));

alter table notes enable row level security;
alter table notes force row level security;
create policy notes_tenant on notes for all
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

alter table audit_log enable row level security;
alter table audit_log force row level security;
create policy audit_log_tenant on audit_log for all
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

-- Privilégios -----------------------------------------------------------------------------------------------------------

revoke all on all tables in schema public from public;
grant usage on schema public to wwa_app;
grant usage on type environment to wwa_app;
grant execute on function wwa_ctx_uuid(text), wwa_ctx_env(), wwa_is_member(uuid) to wwa_app;
grant select on partners, enterprises, organizations, workspaces, users, organization_members to wwa_app;
grant select, insert, update, delete on notes to wwa_app;
grant select, insert on audit_log to wwa_app;
