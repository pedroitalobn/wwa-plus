-- 0016 · Gateway MCP: conexões com servidores MCP remotos e tools com definição fixada (spec 127, fase E4-005). Tokens e o estado do
-- OAuth ficam lacrados pelo cofre; mudança de definição de uma tool vai para quarentena até uma pessoa aceitar.

create table mcp_connections (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  name text not null check (char_length(name) between 1 and 80),
  url text not null check (char_length(url) between 8 and 2048 and url ~ '^https?://'),
  status text not null default 'connecting' check (status in ('connecting', 'needs_auth', 'active', 'error')),
  auth_sealed text check (auth_sealed ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  pending_sealed text check (pending_sealed ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  last_error text check (char_length(last_error) <= 500),
  checked_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table mcp_tools (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  connection_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  definition jsonb not null,
  definition_hash text not null check (definition_hash ~ '^[A-Za-z0-9_-]{43}$'),
  undo text not null check (undo in ('one_click', 'cleanup', 'none')),
  status text not null default 'active' check (status in ('active', 'quarantined', 'missing')),
  pending_definition jsonb,
  pending_hash text check (pending_hash ~ '^[A-Za-z0-9_-]{43}$'),
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, name),
  check ((status = 'quarantined') = (pending_definition is not null)),
  foreign key (connection_id, workspace_id) references mcp_connections (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table mcp_connections enable row level security;
alter table mcp_connections force row level security;
create policy mcp_connections_tenant on mcp_connections for all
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

alter table mcp_tools enable row level security;
alter table mcp_tools force row level security;
create policy mcp_tools_tenant on mcp_tools for all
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

grant select, insert, update, delete on mcp_connections to wwa_app;
grant select, insert, update on mcp_tools to wwa_app;
