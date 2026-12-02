-- 0017 · Catálogo de conexões com saúde e saída de pessoas (spec 129, fase E4-007). Conexões do workspace ou pessoais; ao desligar uma
-- pessoa da organização, numa transação só: conexões pessoais revogadas (tokens apagados), atribuições removidas, agentes passam para
-- quem desligou, conversas assumidas voltam ao agente, e tudo fica na auditoria.

alter table mcp_connections
  add column scope text not null default 'workspace' check (scope in ('workspace', 'personal')),
  add column consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  add column last_ok_at timestamptz;
alter table mcp_connections drop constraint mcp_connections_status_check;
alter table mcp_connections add constraint mcp_connections_status_check
  check (status in ('connecting', 'needs_auth', 'active', 'error', 'revoked'));
alter table mcp_connections add constraint mcp_connections_revoked_without_tokens
  check (status <> 'revoked' or (auth_sealed is null and pending_sealed is null));

-- O papel dono executa o desligamento.
create policy mcp_connections_owner on mcp_connections for all to wwa_owner using (true) with check (true);
grant select, update on mcp_connections to wwa_owner;
create policy function_assignments_owner on function_assignments for all to wwa_owner using (true) with check (true);
grant select, delete on function_assignments to wwa_owner;
grant update (responsible_user_id) on members to wwa_owner;
grant update (handled_by, handled_since) on agent_conversations to wwa_owner;
create policy organization_members_owner_delete on organization_members for delete to wwa_owner using (true);
grant delete on organization_members to wwa_owner;

-- Desliga uma pessoa da organização. A permissão (access.manage) é conferida antes, no core; aqui o banco confere que quem pede é membro
-- e que a pessoa desligada não é a dona nem quem pede.
create function wwa_offboard_member(org uuid, target uuid) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  actor uuid := wwa_ctx_uuid('user_id');
  o record;
  revoked integer;
  transferred integer;
  released integer;
  removed integer;
begin
  if actor is null or not exists (select 1 from organization_members where organization_id = org and user_id = actor) then
    raise exception 'sem acesso à organização' using errcode = '42501';
  end if;
  if not exists (select 1 from organization_members where organization_id = org and user_id = target) then
    raise exception 'pessoa não encontrada' using errcode = 'P0002';
  end if;
  if target = actor or (select role from organization_members where organization_id = org and user_id = target) = 'owner' then
    raise exception 'não é possível desligar esta pessoa' using errcode = '23514';
  end if;
  select id, partner_id, enterprise_id into o from organizations where id = org;

  update mcp_connections
     set status = 'revoked', auth_sealed = null, pending_sealed = null, last_error = 'a pessoa saiu da organização'
   where organization_id = org and scope = 'personal' and created_by = target and status <> 'revoked';
  get diagnostics revoked = row_count;
  update members set responsible_user_id = actor where organization_id = org and responsible_user_id = target;
  get diagnostics transferred = row_count;
  update agent_conversations set handled_by = null, handled_since = null where organization_id = org and handled_by = target;
  get diagnostics released = row_count;
  delete from function_assignments where organization_id = org and user_id = target;
  get diagnostics removed = row_count;
  delete from organization_members where organization_id = org and user_id = target;

  insert into organization_audit_log (partner_id, enterprise_id, organization_id, actor_id, action, target_type, target_id, data)
  values (o.partner_id, o.enterprise_id, org, actor, 'member.offboarded', 'user', target,
          jsonb_build_object('revokedConnections', revoked, 'transferredAgents', transferred,
                             'releasedConversations', released, 'removedAssignments', removed));
  return jsonb_build_object('revokedConnections', revoked, 'transferredAgents', transferred,
                            'releasedConversations', released, 'removedAssignments', removed);
end
$$;
alter function wwa_offboard_member(uuid, uuid) owner to wwa_owner;
grant execute on function wwa_offboard_member(uuid, uuid) to wwa_app;
