-- Fila de atenção (spec 135, E4-004). A fila é uma projeção; aqui só fica o que a pessoa disse que já viu.
create table attention_seen (
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  user_id uuid not null references users (id),
  run_id uuid not null references agent_runs (id),
  seen_at timestamptz not null default now(),
  primary key (user_id, run_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
create index attention_seen_scope on attention_seen (workspace_id, environment, user_id);

alter table attention_seen enable row level security;
alter table attention_seen force row level security;
create policy attention_seen_tenant on attention_seen for all
  using (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and user_id = wwa_ctx_uuid('user_id')
    and wwa_is_member(organization_id)
  )
  with check (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and user_id = wwa_ctx_uuid('user_id')
    and wwa_is_member(organization_id)
  );
create policy attention_seen_owner on attention_seen for all to wwa_owner using (true) with check (true);
grant select, insert, update on attention_seen to wwa_app, wwa_owner;

create index agent_runs_attention on agent_runs (workspace_id, environment, created_at desc)
  where status in ('awaiting_approval', 'escalated', 'failed', 'completed');
