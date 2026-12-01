-- 0008 · Webhooks de saída assinados (spec 007, fase E2-004). Eventos entram numa fila de entregas na mesma transação da mudança
-- (outbox); um despachante envia com assinatura HMAC, tenta de novo com espera crescente e registra cada tentativa.

create table webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  url text not null check (char_length(url) between 8 and 2048 and url ~ '^https?://'),
  events text[] not null check (cardinality(events) between 1 and 32),
  secret_sealed text not null check (secret_sealed ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

create table webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  endpoint_id uuid not null,
  event_id uuid not null,
  event_type text not null check (event_type ~ '^[a-z_]+\.[a-z_]+$'),
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'delivered', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_status_code integer,
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (endpoint_id, event_id),
  foreign key (endpoint_id, workspace_id) references webhook_endpoints (id, workspace_id) on delete cascade,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index webhook_deliveries_due on webhook_deliveries (next_attempt_at) where status in ('pending', 'sending');
create index webhook_deliveries_by_endpoint on webhook_deliveries (endpoint_id, created_at desc);

alter table webhook_endpoints enable row level security;
alter table webhook_endpoints force row level security;
create policy webhook_endpoints_tenant on webhook_endpoints for all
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
create policy webhook_endpoints_owner on webhook_endpoints for select to wwa_owner using (true);

alter table webhook_deliveries enable row level security;
alter table webhook_deliveries force row level security;
create policy webhook_deliveries_tenant on webhook_deliveries for all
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
create policy webhook_deliveries_owner on webhook_deliveries for all to wwa_owner using (true) with check (true);

grant select, insert, update, delete on webhook_endpoints to wwa_app;
grant select, insert, update on webhook_deliveries to wwa_app;
grant select on webhook_endpoints to wwa_owner;
grant select, update on webhook_deliveries to wwa_owner;

-- O despachante atende todos os tenants: pega as entregas vencidas com um "aluguel" de 60 s (quem cair no meio não perde a entrega) e
-- devolve só o necessário para enviar. Só o papel wwa_owner enxerga a fila inteira.
create function wwa_webhook_claim(batch integer)
returns table (id uuid, url text, secret_sealed text, event_id uuid, event_type text, payload jsonb, attempts integer)
language sql volatile security definer set search_path = public
as $$
  with due as (
    select d.id from webhook_deliveries d
     where d.status in ('pending', 'sending') and d.next_attempt_at <= now()
     order by d.next_attempt_at
     limit least(greatest(batch, 1), 100)
     for update skip locked
  )
  update webhook_deliveries d
     set status = 'sending', next_attempt_at = now() + interval '60 seconds'
    from due, webhook_endpoints e
   where d.id = due.id and e.id = d.endpoint_id and e.active
  returning d.id, e.url, e.secret_sealed, d.event_id, d.event_type, d.payload, d.attempts
$$;
alter function wwa_webhook_claim(integer) owner to wwa_owner;
grant execute on function wwa_webhook_claim(integer) to wwa_app;

-- Resultado de uma tentativa: entregue, ou nova tentativa com espera crescente (1 min, 5 min, 30 min, 2 h, 12 h); depois de 6, falhou.
create function wwa_webhook_result(delivery uuid, ok boolean, status_code integer, error text)
returns void
language sql volatile security definer set search_path = public
as $$
  update webhook_deliveries d
     set attempts = d.attempts + 1,
         last_status_code = status_code,
         last_error = left(error, 500),
         status = case when ok then 'delivered' when d.attempts + 1 >= 6 then 'failed' else 'pending' end,
         delivered_at = case when ok then now() else null end,
         next_attempt_at = now() + (array['1 minute', '5 minutes', '30 minutes', '2 hours', '12 hours', '12 hours'])[least(d.attempts + 1, 6)]::interval
   where d.id = delivery and d.status = 'sending'
$$;
alter function wwa_webhook_result(uuid, boolean, integer, text) owner to wwa_owner;
grant execute on function wwa_webhook_result(uuid, boolean, integer, text) to wwa_app;
