-- 0007 · Chaves de API e idempotência da API pública (spec 007, fase E2-004).

-- Chave presa a um workspace e a um ambiente (`wwa_test_…` só alcança o ambiente de teste). Guardamos só o SHA-256 do segredo e um
-- prefixo para a pessoa reconhecer a chave; o segredo aparece uma única vez, na criação.
create table api_keys (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  name text not null check (char_length(name) between 1 and 80),
  prefix text not null check (char_length(prefix) between 8 and 24),
  secret_hash text not null unique check (secret_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null check (cardinality(scopes) between 1 and 64),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  unique (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id),
  foreign key (organization_id, created_by) references organization_members (organization_id, user_id) on delete cascade
);
create index api_keys_by_workspace on api_keys (workspace_id, environment, created_at desc);

-- Respostas guardadas por chave de idempotência (24 h). `pending` enquanto a primeira chamada roda.
create table idempotency_records (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  api_key_id uuid not null,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 255),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'done')),
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  unique (api_key_id, idempotency_key),
  foreign key (api_key_id, workspace_id) references api_keys (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table api_keys enable row level security;
alter table api_keys force row level security;
create policy api_keys_tenant on api_keys for all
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
create policy api_keys_owner on api_keys for select to wwa_owner using (true);

alter table idempotency_records enable row level security;
alter table idempotency_records force row level security;
create policy idempotency_records_tenant on idempotency_records for all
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

grant select, insert, update on api_keys to wwa_app;
grant select, insert, update, delete on idempotency_records to wwa_app;
grant select on api_keys to wwa_owner;

-- A chave chega antes de haver contexto: a busca pelo hash é feita por uma função do papel wwa_owner, que devolve só o necessário para
-- montar a identidade (nunca o hash) e só de chave ativa cujo criador ainda é membro.
create function wwa_api_key_lookup(hash text)
returns table (id uuid, user_id uuid, organization_id uuid, workspace_id uuid, environment environment, scopes text[])
language sql stable security definer set search_path = public
as $$
  select k.id, k.created_by, k.organization_id, k.workspace_id, k.environment, k.scopes
    from api_keys k
   where k.secret_hash = hash
     and k.revoked_at is null
     and exists (select 1 from organization_members m where m.organization_id = k.organization_id and m.user_id = k.created_by)
$$;
alter function wwa_api_key_lookup(text) owner to wwa_owner;
grant execute on function wwa_api_key_lookup(text) to wwa_app;
