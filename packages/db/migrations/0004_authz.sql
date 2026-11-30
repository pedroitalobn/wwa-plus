-- 0004 · Funções, roles e permissões (spec 004). Catálogo de permissões e roles de sistema vivem no código; aqui ficam os roles
-- customizados, as funções, os roles de cada função e as atribuições com escopo.

-- Papel dono das funções de visibilidade entre membros. Sem BYPASSRLS: enxerga organization_members por política própria, e as
-- políticas de leitura da aplicação passam a valer só para wwa_app, então estas funções não reentram nelas (sem recursão).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'wwa_owner') then
    create role wwa_owner nologin nobypassrls;
  end if;
end
$$;
grant wwa_owner to current_user;
grant usage on schema public to wwa_owner;
grant select on organization_members, users to wwa_owner;

create policy organization_members_owner on organization_members for select to wwa_owner using (true);
create policy users_owner on users for select to wwa_owner using (true);

-- Membresia da pessoa do contexto (agora SECURITY DEFINER: usada também dentro da política de organization_members).
create or replace function wwa_is_member(org uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from organization_members m
    where m.organization_id = org and m.user_id = wwa_ctx_uuid('user_id')
  )
$$;
alter function wwa_is_member(uuid) owner to wwa_owner;

create or replace function wwa_is_owner(org uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from organization_members m
    where m.organization_id = org and m.user_id = wwa_ctx_uuid('user_id') and m.role = 'owner'
  )
$$;
alter function wwa_is_owner(uuid) owner to wwa_owner;

-- A pessoa do contexto divide alguma organização com `person`?
create function wwa_shares_org(person uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from organization_members a join organization_members b on a.organization_id = b.organization_id
    where a.user_id = wwa_ctx_uuid('user_id') and b.user_id = person
  )
$$;
alter function wwa_shares_org(uuid) owner to wwa_owner;
grant execute on function wwa_shares_org(uuid) to wwa_app;

-- Membros veem os colegas da mesma organização (nome e e-mail), e não os de outras.
drop policy organization_members_self on organization_members;
create policy organization_members_app on organization_members for select to wwa_app
  using (user_id = wwa_ctx_uuid('user_id') or wwa_is_member(organization_id));
drop policy users_self on users;
create policy users_app on users for select to wwa_app
  using (id = wwa_ctx_uuid('user_id') or wwa_shares_org(id));

-- Quem pode mudar a organização (ex.: política de 2FA) passa a ser decidido por authz.can() na aplicação (permissão
-- organization.security); no banco, a trava é a membresia, como nas demais tabelas.
drop policy organizations_owner_update on organizations;
create policy organizations_member_update on organizations for update to wwa_app
  using (wwa_is_member(id)) with check (wwa_is_member(id));
drop policy organization_audit_log_tenant on organization_audit_log;
create policy organization_audit_log_tenant on organization_audit_log for all
  using (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));

-- Roles customizados da organização ------------------------------------------------------------------------------------
create table roles (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  permissions text[] not null check (cardinality(permissions) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id)
);

-- Funções (o cargo da pessoa) ------------------------------------------------------------------------------------------
create table job_functions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id)
);

-- Roles de cada função: de sistema (system_role) ou customizado (role_id), nunca os dois.
create table job_function_roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  function_id uuid not null,
  system_role text check (system_role in ('owner', 'admin', 'builder', 'operator', 'analyst', 'viewer', 'billing')),
  role_id uuid,
  check ((system_role is null) <> (role_id is null)),
  foreign key (function_id, organization_id) references job_functions (id, organization_id) on delete cascade,
  foreign key (role_id, organization_id) references roles (id, organization_id),
  unique (function_id, system_role),
  unique (function_id, role_id)
);

-- Atribuições: pessoa + função + escopo (organização inteira ou um workspace da mesma organização).
create table function_assignments (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  user_id uuid not null,
  function_id uuid not null,
  scope_type text not null check (scope_type in ('organization', 'workspace')),
  scope_workspace_id uuid,
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  check ((scope_type = 'workspace') = (scope_workspace_id is not null)),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id),
  foreign key (organization_id, user_id) references organization_members (organization_id, user_id),
  foreign key (function_id, organization_id) references job_functions (id, organization_id) on delete cascade,
  foreign key (scope_workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create unique index function_assignments_unique
  on function_assignments (user_id, function_id, scope_type, coalesce(scope_workspace_id, '00000000-0000-0000-0000-000000000000'));
create index function_assignments_user on function_assignments (organization_id, user_id);

-- RLS: membros leem; quem escreve é conferido por authz.can() na aplicação (access.manage) e a organização do contexto precisa bater.
alter table roles enable row level security;
alter table roles force row level security;
create policy roles_tenant on roles for all
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));

alter table job_functions enable row level security;
alter table job_functions force row level security;
create policy job_functions_tenant on job_functions for all
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));

alter table job_function_roles enable row level security;
alter table job_function_roles force row level security;
create policy job_function_roles_tenant on job_function_roles for all
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));

alter table function_assignments enable row level security;
alter table function_assignments force row level security;
create policy function_assignments_tenant on function_assignments for all
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));

grant select, insert, update, delete on roles, job_functions, job_function_roles, function_assignments to wwa_app;
