import type {
  FlagResult,
  KnowledgeSignal,
  RunStatus,
  SignalChange,
  SignalCloseResult,
  SignalPart,
  SignalRuns,
  SignalTx,
  TenantContext,
} from "@wwa/core";
import type pg from "pg";

interface SignalRow {
  id: string;
  problem: KnowledgeSignal["problem"];
  subject: string;
  entity_id: string | null;
  skill_id: string | null;
  detail: string;
  evidence: string | null;
  suggestion: string | null;
  origin_kind: "person" | "agent";
  origin_id: string;
  run_id: string | null;
  times: number;
  status: KnowledgeSignal["status"];
  reason: string | null;
  hold: KnowledgeSignal["hold"];
  change: SignalChange | null;
  curation_run_id: string | null;
  curation_status: RunStatus | null;
  attempts: number;
  decided_by: string | null;
  created_at: Date;
  updated_at: Date;
}
const toSignal = (r: SignalRow): KnowledgeSignal => ({
  id: r.id,
  problem: r.problem,
  subject: r.subject,
  entityId: r.entity_id,
  skillId: r.skill_id,
  detail: r.detail,
  evidence: r.evidence,
  suggestion: r.suggestion,
  originKind: r.origin_kind,
  originId: r.origin_id,
  runId: r.run_id,
  times: r.times,
  status: r.status,
  reason: r.reason,
  hold: r.hold,
  change: r.change,
  curation: r.curation_run_id === null ? null : { runId: r.curation_run_id, status: r.curation_status ?? "canceled" },
  attempts: r.attempts,
  decidedBy: r.decided_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

type Transaction = <A>(settings: Record<string, string>, work: (c: pg.PoolClient) => Promise<A>) => Promise<A>;

/** Os sinais na fila de execuções (migração 0036): cada função confere o aluguel. */
export function signalRuns(transaction: Transaction, leased: <A>(work: () => Promise<A>) => Promise<A>): SignalRuns {
  const call = <A>(sql: string, values: unknown[]) =>
    leased(() =>
      transaction({}, async (c) => {
        const r = await c.query<{ result: A }>(`select ${sql} as result`, values);
        return (r.rows[0] as { result: A }).result;
      }),
    );
  return {
    flagKnowledge: (runId, token, signal) =>
      call<FlagResult>("wwa_run_flag_knowledge($1, $2, $3)", [runId, token, JSON.stringify(signal)]),
    signalPart: (runId, token) => call<SignalPart | null>("wwa_run_signal_part($1, $2)", [runId, token]),
    signalClose: (runId, token, outcome) =>
      call<SignalCloseResult>("wwa_run_signal_close($1, $2, $3)", [runId, token, JSON.stringify(outcome)]),
  };
}

/** Os sinais na transação do tenant. `scope` filtra por organização, workspace e ambiente em $1 a $3. */
export function signalOps(
  c: pg.PoolClient,
  ctx: TenantContext,
  scope: string,
  scopeArgs: readonly unknown[],
): SignalTx {
  const select = (rest: string, args: readonly unknown[]) =>
    c.query<SignalRow>(
      `select k.*, r.status as curation_status
         from (select * from knowledge_signals where ${scope} ${rest}) k left join agent_runs r on r.id = k.curation_run_id
        order by k.created_at desc, k.id`,
      [...scopeArgs, ...args],
    );
  /** Muda a situação de um sinal que ainda está numa das esperadas; a segunda pessoa não acha nada. */
  const close = async (id: string, from: string, set: string, args: readonly unknown[] = []) => {
    const r = await c.query(
      `update knowledge_signals set ${set}, decided_by = $5, updated_at = clock_timestamp()
        where ${scope} and id = $4 and status in (${from})`,
      [...scopeArgs, id, ctx.userId, ...args],
    );
    return r.rowCount === 1 ? "ok" : "stale";
  };
  const lock = (id: string, status: string) =>
    c.query(`select 1 from knowledge_signals where ${scope} and id = $4 and status = $5 for update`, [
      ...scopeArgs,
      id,
      status,
    ]);
  const get = async (id: string) => {
    const row = (await select("and id = $4", [id])).rows[0];
    return row === undefined ? null : toSignal(row);
  };
  return {
    async listSignals() {
      return (await select("order by created_at desc, id limit 500", [])).rows.map(toSignal);
    },
    getSignal: get,
    async flagSignal(signal) {
      const saved = await c.query<{ id: string }>(
        "select wwa_signal_flag($1, $2, $3, $4, $5, 'person', $6, null, $7) as id",
        [
          ctx.partnerId,
          ctx.enterpriseId,
          ctx.organizationId,
          ctx.workspaceId,
          ctx.environment,
          ctx.userId,
          JSON.stringify(signal),
        ],
      );
      const r = await c.query<FlagResult>(
        `select id, subject, entity_id is not null or skill_id is not null as known, times
           from knowledge_signals where ${scope} and id = $4`,
        [...scopeArgs, saved.rows[0]?.id],
      );
      return r.rows[0] as FlagResult;
    },
    async curateSignal(id, runId) {
      await c.query(
        `update knowledge_signals set curation_run_id = $5, attempts = attempts + 1, updated_at = clock_timestamp()
          where ${scope} and id = $4`,
        [...scopeArgs, id, runId],
      );
    },
    async acceptSignal(id) {
      if ((await lock(id, "proposed")).rowCount !== 1) return "stale";
      const signal = await get(id);
      if (signal === null || signal.change === null) return "stale";
      // Desfeita se a mudança não valer mais: a página criada para ela também não fica.
      await c.query("savepoint accept_signal");
      const page = signal.change.page;
      const created =
        signal.entityId !== null || page === null
          ? null
          : await c.query<{ id: string }>(
              `with old as (
                 select id from map_entities where ${scope} and kind = $6 and wwa_name_key(name) = wwa_name_key($7) order by created_at, id limit 1
               ), new as (
                 insert into map_entities (partner_id, enterprise_id, organization_id, workspace_id, environment, kind, name)
                 select $4::uuid, $5::uuid, $1, $2, $3, $6::text, $7::text where not exists (select 1 from old) returning id
               ) select id from old union all select id from new`,
              [...scopeArgs, ctx.partnerId, ctx.enterpriseId, page.kind, page.name],
            );
      const entityId = signal.entityId ?? created?.rows[0]?.id ?? null;
      const r = await c.query<{ change: SignalChange | null }>(
        "select wwa_signal_apply(k, $2, k.change, 'person', $3, k.curation_run_id) as change from knowledge_signals k where k.id = $1",
        [id, entityId, ctx.userId],
      );
      const change = r.rows[0]?.change ?? null;
      if (change === null) {
        await c.query("rollback to savepoint accept_signal");
        return "stale";
      }
      return close(id, "'proposed'", "status = 'applied', change = $6, entity_id = $7", [
        JSON.stringify(change),
        entityId,
      ]);
    },
    dismissSignal: (id) => close(id, "'open', 'proposed'", "status = 'dismissed'"),
    async undoSignal(id) {
      if ((await lock(id, "applied")).rowCount !== 1) return "stale";
      const r = await c.query<{ done: boolean }>(
        "select wwa_signal_undo(k) as done from knowledge_signals k where k.id = $1",
        [id],
      );
      if (r.rows[0]?.done !== true) return "stale";
      return close(id, "'applied'", "status = 'undone'");
    },
  };
}
