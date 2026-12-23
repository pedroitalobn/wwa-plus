-- 0033 · Cancelamento que sempre termina (specs 010 e 107). Se o trabalhador cai depois do pedido de cancelamento, ninguém mais pega a
-- execução e ela ficava "em andamento" para sempre; o mesmo se o pedido cruza com a parada para aprovação. O trabalhador chama esta
-- função antes de buscar a próxima execução.

create index agent_runs_canceling on agent_runs (id)
  where cancel_requested and status in ('queued', 'running', 'awaiting_approval');

create function wwa_run_settle_canceled() returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  settled integer;
begin
  update agent_runs set status = 'canceled', error = 'cancelada', finished_at = now(), lease_expires_at = null
   where id in (
     select id from agent_runs
      where cancel_requested
        and (status in ('queued', 'awaiting_approval') or (status = 'running' and lease_expires_at < now()))
      limit 100
      for update skip locked
   );
  get diagnostics settled = row_count;
  return settled;
end
$$;
alter function wwa_run_settle_canceled() owner to wwa_owner;
revoke all on function wwa_run_settle_canceled() from public;
grant execute on function wwa_run_settle_canceled() to wwa_app;
