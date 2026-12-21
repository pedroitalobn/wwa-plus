import { Effect } from "effect";
import { isTimezone, nextRun } from "../insights/schedule.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import { checkSignal, curationTask } from "./curation.ts";
import { curatorOf } from "./programs.ts";
import type { KnowledgeSignal, SignalStatus } from "./signals.ts";

/**
 * Fábrica de conhecimento (spec 117). Sinalizar e ver exigem `agents.run`; chamar o Curador, decidir, desfazer e ligar a passada noturna,
 * `agents.manage` (a rota confere).
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIVE = new Set(["queued", "running", "awaiting_approval"]);
const DAY_MS = 24 * 3_600_000;
/** Quantos sinais um clique manda ao Curador. */
export const CURATE_LIMIT = 20;
export const NIGHTLY_AT = "03:00";

const waiting = (s: KnowledgeSignal) => s.status === "open" && (s.curation === null || !LIVE.has(s.curation.status));

export const getSignals = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => {
    const [signals, routines, agents] = await Promise.all([tx.listSignals(), tx.listRoutines(), tx.listAgents()]);
    const routine = routines.find((r) => r.purpose === "brain_curation");
    const month = Date.now() - 30 * DAY_MS;
    return {
      signals,
      metrics: {
        open: signals.filter((s) => s.status === "open").length,
        proposed: signals.filter((s) => s.status === "proposed").length,
        fixed: signals.filter((s) => s.status === "applied" && s.updatedAt.getTime() >= month).length,
        repeated: signals.filter((s) => (s.status === "open" || s.status === "proposed") && s.times > 1).length,
      },
      nightly:
        routine === undefined || routine.paused ? null : { nextRunAt: routine.nextRunAt, timezone: routine.timezone },
      agents: agents.map((a) => ({ id: a.id, name: a.name })),
    };
  });

export const flagSignal = (store: TenancyStore, ctx: TenantContext, input: Parameters<typeof checkSignal>[0]) =>
  Effect.gen(function* () {
    const signal = checkSignal(input);
    if (typeof signal === "string") return yield* Effect.fail(new InvalidInput({ field: signal }));
    return yield* inTenant(store, ctx, (tx) => tx.flagSignal(signal));
  });

/** Uma execução do Curador por sinal. Devolve a primeira. */
export async function startCurations(
  tx: TenantTx,
  input: { curatorId: string; signals: readonly KnowledgeSignal[]; routineId?: string | null },
) {
  const curator = (await tx.listAgents()).find((a) => a.id === input.curatorId);
  const budgetMicros = curator?.runBudgetMicros ?? (await tx.getAgentDefaults()).runBudgetMicros;
  const runs = [];
  for (const s of input.signals) {
    const run = await tx.insertRun({
      agentId: input.curatorId,
      input: curationTask(s.subject),
      budgetMicros,
      doneWhen: null,
      routineId: input.routineId ?? null,
      purpose: "brain_curation",
    });
    if (run === null) throw new Error("curador sem agente");
    await tx.curateSignal(s.id, run.id);
    runs.push(run);
  }
  return runs;
}

/** Os sinais que esperam, do mais antigo ao mais novo. */
export const waitingSignals = async (tx: TenantTx) => (await tx.listSignals()).filter(waiting).reverse();

/** Chama o Curador agora, para um sinal ou para os que esperam. */
export const curateSignals = (store: TenancyStore, ctx: TenantContext, id: string | null) =>
  Effect.gen(function* () {
    if (id !== null && !UUID.test(id)) return yield* Effect.fail(new NotFound());
    const picked = yield* inTenant(store, ctx, async (tx) =>
      (await waitingSignals(tx)).filter((s) => id === null || s.id === id).slice(0, CURATE_LIMIT),
    );
    if (picked.length === 0) {
      if (id !== null) return yield* Effect.fail(new NotFound());
      return { runs: 0 };
    }
    const curatorId = yield* curatorOf(store, ctx);
    const runs = yield* inTenant(store, ctx, async (tx) => {
      const started = await startCurations(tx, { curatorId, signals: picked });
      await tx.appendAudit({
        action: "knowledge.curation_started",
        targetType: "agent",
        targetId: curatorId,
        data: { signals: started.length },
      });
      return started.length;
    });
    return { runs };
  });

/** Aceitar aplica a proposta; recusar fecha o sinal sem mudar nada (vale também para um que ainda está aberto). */
export const decideSignal = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; decision: "accept" | "dismiss" },
) => change(store, ctx, input.id, input.decision);
/** Volta a página ou a skill ao que era antes da correção. */
export const undoSignal = (store: TenancyStore, ctx: TenantContext, id: string) => change(store, ctx, id, "undo");

const change = (store: TenancyStore, ctx: TenantContext, id: string, action: "accept" | "dismiss" | "undo") =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const result = yield* inTenant(store, ctx, async (tx): Promise<"missing" | "stale" | SignalStatus> => {
      const signal = await tx.getSignal(id);
      if (signal === null) return "missing";
      const done =
        action === "accept"
          ? await tx.acceptSignal(id)
          : action === "undo"
            ? await tx.undoSignal(id)
            : await tx.dismissSignal(id);
      if (done === "stale") return "stale";
      if (action === "dismiss" && signal.curation !== null && LIVE.has(signal.curation.status))
        await tx.requestCancel(signal.curation.runId);
      await tx.appendAudit({
        action: action === "accept" ? "knowledge.accepted" : `knowledge.${action === "undo" ? "undone" : "dismissed"}`,
        targetType: "knowledge_signal",
        targetId: id,
        data: { subject: signal.subject },
      });
      return (await tx.getSignal(id))?.status ?? "missing";
    });
    if (result === "missing") return yield* Effect.fail(new NotFound());
    if (result === "stale") return yield* Effect.fail(new Conflict());
    return { id, status: result };
  });

/** Liga ou desliga a passada noturna, às 3h no fuso de quem ligou. É uma rotina da agenda. */
export const setNightly = (store: TenancyStore, ctx: TenantContext, input: { enabled: boolean; timezone: string }) =>
  Effect.gen(function* () {
    if (input.enabled && !isTimezone(input.timezone))
      return yield* Effect.fail(new InvalidInput({ field: "timezone" }));
    const curatorId = input.enabled ? yield* curatorOf(store, ctx) : null;
    return yield* inTenant(store, ctx, async (tx) => {
      const current = (await tx.listRoutines()).find((r) => r.purpose === "brain_curation");
      const running = current !== undefined && !current.paused;
      if (running === input.enabled) return { nextRunAt: current?.nextRunAt ?? null };
      if (current !== undefined) await tx.deleteRoutine(current.id);
      let nextRunAt: Date | null = null;
      if (curatorId !== null) {
        const schedule = {
          kind: "daily" as const,
          atTime: NIGHTLY_AT,
          weekday: null,
          everyHours: null,
          timezone: input.timezone,
        };
        nextRunAt = nextRun(schedule, new Date());
        const created = await tx.insertRoutine({
          agentId: curatorId,
          task: "Resolver os sinais do Cérebro.",
          ...schedule,
          nextRunAt,
          doneWhen: null,
          purpose: "brain_curation",
        });
        if (created === null) throw new Error("curador sem agente");
      }
      await tx.appendAudit({
        action: input.enabled ? "knowledge.nightly_on" : "knowledge.nightly_off",
        targetType: "workspace",
        targetId: ctx.workspaceId,
        data: { timezone: input.timezone },
      });
      return { nextRunAt };
    });
  });
