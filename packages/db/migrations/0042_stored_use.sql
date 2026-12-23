-- O agente usa o que guardou (spec 170): memória, tabelas e arquivos voltam para ele pela execução que está rodando.

-- "Sempre lembrar": entra antes das outras quando as anotações não cabem todas.
alter table agent_memories add column pinned boolean not null default false;
grant update on agent_memories to wwa_owner;
grant update on org_table_rows to wwa_owner;
grant select on members to wwa_owner;

-- A execução, só para quem tem o aluguel. Uso interno das funções abaixo.
create function wwa_run_held(run uuid, held bigint) returns agent_runs
language plpgsql volatile set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  select * into r from agent_runs where id = run for update;
  if r.id is null or r.status <> 'running' or r.lease_token <> held or r.lease_expires_at < now() then
    raise exception 'aluguel perdido' using errcode = 'WW001';
  end if;
  return r;
end
$$;
revoke all on function wwa_run_held(uuid, bigint) from public;
grant execute on function wwa_run_held(uuid, bigint) to wwa_owner;

-- As anotações do agente, das marcadas para as mais recentes. Quem escolhe o que cabe é o núcleo.
create function wwa_run_memories(run uuid, token bigint) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  r := wwa_run_held(run, token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'content', m.content, 'pinned', m.pinned)
                     order by m.pinned desc, m.updated_at desc, m.id)
      from (select * from agent_memories x
             where x.agent_id = r.agent_id and x.workspace_id = r.workspace_id and x.environment = r.environment and x.deleted_at is null
             order by x.pinned desc, x.updated_at desc, x.id limit 500) m), '[]'::jsonb);
end
$$;
alter function wwa_run_memories(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_memories(uuid, bigint) to wwa_app;

-- Guarda, ou troca uma anotação do próprio agente. A que uma pessoa escreveu não é trocada; a repetida não entra duas vezes.
drop function wwa_run_remember(uuid, bigint, text);
create function wwa_run_remember(run uuid, token bigint, memory text, replaces uuid) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  body text := left(trim(memory), 2000);
  saved uuid;
  outcome text := 'saved';
begin
  r := wwa_run_held(run, token);
  if replaces is not null then
    update agent_memories m set content = body, updated_at = now()
     where m.id = replaces and m.agent_id = r.agent_id and m.workspace_id = r.workspace_id and m.environment = r.environment
       and m.deleted_at is null and m.source = 'agent'
    returning m.id into saved;
    outcome := case when saved is null then 'kept' else 'replaced' end;
  end if;
  if saved is null then
    select m.id into saved from agent_memories m
     where m.agent_id = r.agent_id and m.workspace_id = r.workspace_id and m.environment = r.environment and m.deleted_at is null
       and lower(trim(m.content)) = lower(body)
     order by m.created_at limit 1;
    if saved is not null then
      return jsonb_build_object('id', saved, 'outcome', 'known');
    end if;
    insert into agent_memories (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, content, source,
                                created_by)
    values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, body, 'agent', r.agent_id)
    returning id into saved;
  end if;
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (r.partner_id, r.enterprise_id, r.organization_id, r.workspace_id, r.environment, r.agent_id, 'agent',
          case outcome when 'replaced' then 'memory.corrected' else 'memory.saved' end,
          'agent_memory', saved, jsonb_build_object('agentId', r.agent_id, 'runId', r.id));
  return jsonb_build_object('id', saved, 'outcome', outcome);
end
$$;
alter function wwa_run_remember(uuid, bigint, text, uuid) owner to wwa_owner;
grant execute on function wwa_run_remember(uuid, bigint, text, uuid) to wwa_app;

-- O que esta execução alcança numa tabela: o menor entre o acesso do agente (pelos times) e o de quem começou a cadeia (dono ou times).
-- Nulo = não alcança, e a tabela não existe para ela.
create function wwa_run_table_access(r agent_runs, wanted uuid) returns text
language sql stable set search_path = public
as $$
  with asker as (
    select m.id, m.user_id from members m
     where m.organization_id = r.organization_id and m.kind = 'person' and m.user_id = (r.requester_chain -> 0 ->> 'id')::uuid
       and r.requester_chain -> 0 ->> 'kind' = 'person'
  ), agent as (
    select a.member_id as id from agents a where a.id = r.agent_id
  ), found as (
    select t.id, t.owner_user_id from org_tables t
     where t.id = wanted and t.workspace_id = r.workspace_id and t.environment = r.environment and t.archived_at is null
  ), rights as (
    select (select bool_or(g.access = 'write') from org_table_grants g join team_memberships tm on tm.team_id = g.team_id
             where g.table_id = f.id and tm.member_id = (select id from agent)) as agent_writes,
           case when f.owner_user_id = (select user_id from asker) then true
                else (select bool_or(g.access = 'write') from org_table_grants g join team_memberships tm on tm.team_id = g.team_id
                       where g.table_id = f.id and tm.member_id = (select id from asker)) end as asker_writes
      from found f
  )
  select case when agent_writes is null or asker_writes is null then null
              when agent_writes and asker_writes then 'write' else 'read' end from rights;
$$;
revoke all on function wwa_run_table_access(agent_runs, uuid) from public;
grant execute on function wwa_run_table_access(agent_runs, uuid) to wwa_owner;

create function wwa_run_tables(run uuid, token bigint) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  r := wwa_run_held(run, token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'columns', x.columns, 'access', x.access) order by lower(x.name), x.id)
      from (select t.id, t.name, t.columns, wwa_run_table_access(r, t.id) as access from org_tables t
             where t.workspace_id = r.workspace_id and t.environment = r.environment and t.archived_at is null) x
     where x.access is not null), '[]'::jsonb);
end
$$;
alter function wwa_run_tables(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_tables(uuid, bigint) to wwa_app;

-- As linhas mais recentes, na ordem em que entraram. Nulo se a execução não alcança a tabela.
create function wwa_run_table_rows(run uuid, token bigint, wanted uuid, max_rows integer) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  r := wwa_run_held(run, token);
  if wwa_run_table_access(r, wanted) is null then
    return null;
  end if;
  return jsonb_build_object(
    'total', (select count(*) from org_table_rows where table_id = wanted and deleted_at is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'data', x.data) order by x.created_at, x.id)
                        from (select * from org_table_rows w where w.table_id = wanted and w.deleted_at is null
                               order by w.created_at desc, w.id desc limit least(greatest(max_rows, 1), 5000)) x), '[]'::jsonb));
end
$$;
alter function wwa_run_table_rows(uuid, bigint, uuid, integer) owner to wwa_owner;
grant execute on function wwa_run_table_rows(uuid, bigint, uuid, integer) to wwa_app;

-- Corrige uma linha como o agente: nova versão e auditoria; só coluna que existe, com o tipo certo.
create function wwa_run_table_update(run uuid, token bigint, wanted uuid, wanted_row uuid, vals jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
  t org_tables%rowtype;
  allowed text;
  k text;
  v jsonb;
  col jsonb;
  changed org_table_rows%rowtype;
begin
  r := wwa_run_held(run, token);
  allowed := wwa_run_table_access(r, wanted);
  if allowed is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if allowed <> 'write' then
    return jsonb_build_object('status', 'forbidden');
  end if;
  select * into t from org_tables where id = wanted;
  if jsonb_typeof(vals) <> 'object' or vals = '{}'::jsonb then
    return jsonb_build_object('status', 'invalid', 'field', 'values');
  end if;
  for k, v in select * from jsonb_each(vals) loop
    select c into col from jsonb_array_elements(t.columns) c where c ->> 'key' = k;
    if col is null
       or (col ->> 'type' = 'number' and jsonb_typeof(v) <> 'number')
       or (col ->> 'type' = 'boolean' and jsonb_typeof(v) <> 'boolean')
       or (col ->> 'type' in ('text', 'date') and jsonb_typeof(v) <> 'string') then
      return jsonb_build_object('status', 'invalid', 'field', k);
    end if;
  end loop;
  update org_table_rows w set data = w.data || vals, version = w.version + 1, updated_at = now()
   where w.table_id = wanted and w.id = wanted_row and w.deleted_at is null
  returning * into changed;
  if changed.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  insert into org_table_row_versions (partner_id, enterprise_id, organization_id, workspace_id, environment, row_id, version, data,
                                      changed_by_kind, changed_by)
  values (t.partner_id, t.enterprise_id, t.organization_id, t.workspace_id, t.environment, changed.id, changed.version, changed.data,
          'agent', r.agent_id);
  insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment, actor_id, actor_kind, action,
                         target_type, target_id, data)
  values (t.partner_id, t.enterprise_id, t.organization_id, t.workspace_id, t.environment, r.agent_id, 'agent', 'table.row_updated',
          'org_table', t.id, jsonb_build_object('rowId', changed.id, 'version', changed.version, 'runId', r.id, 'values', vals));
  return jsonb_build_object('status', 'ok', 'rowId', changed.id);
end
$$;
alter function wwa_run_table_update(uuid, bigint, uuid, uuid, jsonb) owner to wwa_owner;
grant execute on function wwa_run_table_update(uuid, bigint, uuid, uuid, jsonb) to wwa_app;

-- Os arquivos da biblioteca do workspace, do mais novo ao mais antigo, e o texto de um deles.
create function wwa_run_files(run uuid, token bigint) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  r := wwa_run_held(run, token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'at', f.created_at) order by f.created_at desc, f.id)
      from (select * from agent_files x
             where x.workspace_id = r.workspace_id and x.environment = r.environment and x.deleted_at is null
             order by x.created_at desc, x.id limit 500) f), '[]'::jsonb);
end
$$;
alter function wwa_run_files(uuid, bigint) owner to wwa_owner;
grant execute on function wwa_run_files(uuid, bigint) to wwa_app;

create function wwa_run_file(run uuid, token bigint, wanted uuid) returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  r agent_runs%rowtype;
begin
  r := wwa_run_held(run, token);
  return (select f.content from agent_files f
           where f.id = wanted and f.workspace_id = r.workspace_id and f.environment = r.environment and f.deleted_at is null);
end
$$;
alter function wwa_run_file(uuid, bigint, uuid) owner to wwa_owner;
grant execute on function wwa_run_file(uuid, bigint, uuid) to wwa_app;
