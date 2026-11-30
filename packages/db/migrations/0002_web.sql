-- 0002 · Raspagem e proxies personalizados (spec 156, doc 41). Molde de tabela de negócio da 0001.

create type proxy_kind as enum ('http', 'https', 'socks5');

create table proxy_profiles (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  name text not null check (char_length(name) between 1 and 80),
  kind proxy_kind not null,
  host text not null check (host ~ '^[A-Za-z0-9.-]{1,253}$' or host ~ '^\[[0-9A-Fa-f:]{2,45}\]$'),
  port integer not null check (port between 1 and 65535),
  -- Usuário e senha do proxy só cifrados (SecretBox, envelope encryption); nunca em texto claro.
  credentials_sealed text check (credentials_sealed is null or credentials_sealed like 'v1.%'),
  is_default boolean not null default false,
  created_by uuid not null references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- O Chromium não autentica em SOCKS5.
  check (kind <> 'socks5' or credentials_sealed is null),
  unique (workspace_id, environment, name),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create unique index proxy_profiles_one_default on proxy_profiles (workspace_id, environment) where is_default;

alter table proxy_profiles enable row level security;
alter table proxy_profiles force row level security;
create policy proxy_profiles_tenant on proxy_profiles for all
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

grant usage on type proxy_kind to wwa_app;
grant select, insert, update, delete on proxy_profiles to wwa_app;
