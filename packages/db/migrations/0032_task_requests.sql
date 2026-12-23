-- 0032 · Tarefas pedidas pela API pública (spec 107, fase E2-005). A tarefa é uma execução numa conversa; aqui fica o que só a API sabe:
-- os metadados de quem chamou e a resposta que foi continuada.

create table task_requests (
  run_id uuid primary key,
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  previous_run_id uuid,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (run_id, workspace_id) references agent_runs (id, workspace_id) on delete cascade,
  foreign key (previous_run_id, workspace_id) references agent_runs (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);

alter table task_requests enable row level security;
alter table task_requests force row level security;
create policy task_requests_tenant on task_requests for all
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
grant select, insert on task_requests to wwa_app;
-- Uma resposta é continuada uma vez só, mesmo com dois pedidos ao mesmo tempo.
create unique index task_requests_continued on task_requests (previous_run_id) where previous_run_id is not null;
