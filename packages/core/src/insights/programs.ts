import { Effect } from "effect";
import { CURATE_LIMIT, startCurations, waitingSignals } from "../brain/signal-programs.ts";
import { DEFAULT_TOOLS } from "../harness/tools.ts";
import type { AgentArea, DoneWhen, RunQueue } from "../harness/types.ts";
import { isAgentArea } from "../harness/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { isTimezone, nextRun } from "./schedule.ts";
import type { ModelUsageRow, ReviewRow, RoutineKind, UsageRow } from "./types.ts";

/**
 * Painéis de ROI e consumo (specs 141 e 142), agenda (spec 141) e biblioteca (spec 143). Ler exige `agents.run`; mudar linha de base e
 * rotinas e apagar arquivos exige `agents.manage` (a rota confere). Custos de modelo e valor economizado são sempre estimativas.
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;

interface Bucket {
  runs: number;
  delivered: number;
  needsReview: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  spentMicros: number;
}
const empty = (): Bucket => ({
  runs: 0,
  delivered: 0,
  needsReview: 0,
  failed: 0,
  inputTokens: 0,
  outputTokens: 0,
  spentMicros: 0,
});
const add = (b: Bucket, r: UsageRow) => {
  b.runs += 1;
  if (r.status === "completed" && r.closing === "delivered") b.delivered += 1;
  if (r.status === "completed" && r.closing === "needs_review") b.needsReview += 1;
  if (r.status === "failed" || r.status === "escalated" || r.closing === "blocked") b.failed += 1;
  b.inputTokens += r.inputTokens;
  b.outputTokens += r.outputTokens;
  b.spentMicros += r.spentMicros;
};

/** Consumo dos modelos numa fatia (fornecedor, modelo ou agente): a execução que passa duas vezes pela fatia conta uma. */
interface ModelBucket {
  readonly runIds: Set<string>;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  spentMicros: number;
}
const slice = (map: Map<string, ModelBucket>, key: string, r: ModelUsageRow) => {
  const b = map.get(key) ?? { runIds: new Set(), turns: 0, inputTokens: 0, outputTokens: 0, spentMicros: 0 };
  b.runIds.add(r.runId);
  b.turns += r.turns;
  b.inputTokens += r.inputTokens;
  b.outputTokens += r.outputTokens;
  b.spentMicros += r.spentMicros;
  map.set(key, b);
};
const totals = ({ runIds, ...b }: ModelBucket) => ({ runs: runIds.size, ...b });
/** O que mais custa primeiro; no empate (modelos sem preço), o que mais usou tokens. */
const heaviest = (
  a: { spentMicros: number; inputTokens: number; outputTokens: number },
  b: { spentMicros: number; inputTokens: number; outputTokens: number },
) => b.spentMicros - a.spentMicros || b.inputTokens + b.outputTokens - a.inputTokens - a.outputTokens;

/** O modelo é sempre `fornecedor/modelo`; turno antigo, sem modelo registrado, não é atribuído a ninguém. */
const UNKNOWN = "unknown";
const vendorOf = (model: string | null) => model?.split("/")[0] ?? UNKNOWN;

/** Cada parecer como consumo do modelo que o deu (spec 132). */
const reviewUsage = (reviews: readonly ReviewRow[]) =>
  reviews.flatMap((r) =>
    r.opinions.map(
      (o): ModelUsageRow => ({
        runId: r.runId,
        agentId: r.agentId,
        model: o.requested,
        answered: o.model,
        turns: 1,
        inputTokens: o.usage.inputTokens,
        outputTokens: o.usage.outputTokens,
        spentMicros: o.usage.costMicros,
      }),
    ),
  );

/** O que cada revisor pegou (spec 132): `alone` conta quando só ele apontou um problema e o outro aprovou. */
export function reviewerStats(reviews: readonly ReviewRow[]) {
  const by = new Map<
    string,
    { model: string; reviews: number; problems: number; alone: number; spentMicros: number }
  >();
  for (const r of reviews)
    for (const o of r.opinions) {
      const s = by.get(o.requested) ?? { model: o.requested, reviews: 0, problems: 0, alone: 0, spentMicros: 0 };
      s.reviews += 1;
      if (o.verdict === "problem") {
        s.problems += 1;
        if (r.outcome === "split") s.alone += 1;
      }
      s.spentMicros += o.usage.costMicros;
      by.set(o.requested, s);
    }
  return [...by.values()].sort((a, b) => b.reviews - a.reviews || a.model.localeCompare(b.model));
}

/** Consumo por fornecedor, com a parte de cada agente, e por modelo pedido e que respondeu (spec 142), trabalho e revisão separados. */
export function modelUsage(work: readonly ModelUsageRow[], reviews: readonly ReviewRow[] = []) {
  const rows = [
    ...work.map((r) => ({ ...r, review: false })),
    ...reviewUsage(reviews).map((r) => ({ ...r, review: true })),
  ];
  const vendors = new Map<string, ModelBucket>();
  const agents = new Map<string, Map<string, ModelBucket>>();
  const models = new Map<string, ModelBucket>();
  const keys = new Map<string, { model: string; answered: string | null; review: boolean }>();
  for (const r of rows) {
    const vendor = vendorOf(r.model);
    slice(vendors, vendor, r);
    const inVendor = agents.get(vendor) ?? new Map<string, ModelBucket>();
    agents.set(vendor, inVendor);
    slice(inVendor, r.agentId, r);
    const model = r.model ?? UNKNOWN;
    const key = JSON.stringify([model, r.answered, r.review]);
    keys.set(key, { model, answered: r.answered, review: r.review });
    slice(models, key, r);
  }
  return {
    byVendor: [...vendors.entries()]
      .map(([vendor, b]) => ({
        vendor,
        ...totals(b),
        agents: [...(agents.get(vendor) ?? new Map<string, ModelBucket>()).entries()]
          .map(([agentId, a]) => ({ agentId, ...totals(a) }))
          .sort(heaviest),
      }))
      .sort(heaviest),
    byModel: [...models.entries()]
      .map(([key, b]) => {
        const { model, answered, review } = keys.get(key) ?? { model: UNKNOWN, answered: null, review: false };
        return { vendor: vendorOf(model), model, answered, review, ...totals(b) };
      })
      .sort(heaviest),
  };
}

/** Consumo e ROI dos últimos `days` dias, por agente, por área e por dia. */
export const insights = (store: TenancyStore, ctx: TenantContext, days: number) =>
  inTenant(store, ctx, async (tx) => {
    const span = Math.min(Math.max(Math.trunc(days), 1), 90);
    const since = new Date(Date.now() - span * DAY_MS);
    const [rows, turns, allReviews, agents, baselines] = await Promise.all([
      tx.listUsage(since),
      tx.listModelUsage(since),
      tx.listReviews(since),
      tx.listAgents(),
      tx.listRoiBaselines(),
    ]);
    const areaOf = new Map(agents.map((a) => [a.id, a.area]));
    const byAgent = new Map<string, Bucket>();
    const byArea = new Map<AgentArea, Bucket>();
    const byDay = new Map<string, Bucket>();
    const total = empty();
    const reviews = allReviews.filter((r) => areaOf.has(r.agentId));
    // O gasto da execução já traz a revisão; os tokens dela entram aqui.
    const reviewTokens = new Map<string, { input: number; output: number }>();
    for (const r of reviews)
      for (const o of r.opinions) {
        const t = reviewTokens.get(r.runId) ?? { input: 0, output: 0 };
        reviewTokens.set(r.runId, { input: t.input + o.usage.inputTokens, output: t.output + o.usage.outputTokens });
      }
    for (const row of rows) {
      const extra = reviewTokens.get(row.runId) ?? { input: 0, output: 0 };
      const r = { ...row, inputTokens: row.inputTokens + extra.input, outputTokens: row.outputTokens + extra.output };
      const area = areaOf.get(r.agentId);
      if (area === undefined) continue;
      for (const [map, key] of [
        [byAgent, r.agentId],
        [byArea, area],
        [byDay, r.createdAt.toISOString().slice(0, 10)],
      ] as const) {
        const b = (map as Map<string, Bucket>).get(key) ?? empty();
        add(b, r);
        (map as Map<string, Bucket>).set(key, b);
      }
      add(total, r);
    }
    const roi = [...byArea.entries()].map(([area, b]) => {
      const base = baselines.find((x) => x.area === area) ?? null;
      const hoursSaved = base === null ? null : (b.delivered * base.minutesPerDelivery) / 60;
      const valueMicros = base === null || hoursSaved === null ? null : Math.round(hoursSaved * base.hourlyCostMicros);
      return {
        area,
        ...b,
        baseline: base,
        hoursSaved,
        valueMicros,
        // Retorno = valor economizado ÷ custo estimado do modelo; sem custo, não há razão a mostrar.
        roi: valueMicros === null || b.spentMicros === 0 ? null : valueMicros / b.spentMicros,
      };
    });
    return {
      days: span,
      total,
      byAgent: [...byAgent.entries()].map(([agentId, b]) => ({
        agentId,
        area: areaOf.get(agentId) ?? "atendimento",
        ...b,
      })),
      ...modelUsage(
        turns.filter((r) => areaOf.has(r.agentId)),
        reviews,
      ),
      reviewers: reviewerStats(reviews),
      byArea: roi,
      byDay: [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, b]) => ({ day, ...b })),
      baselines,
    };
  });

export const setRoiBaseline = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { area: string; minutesPerDelivery: number; hourlyCostUsd: number },
) =>
  Effect.gen(function* () {
    if (!isAgentArea(input.area)) return yield* Effect.fail(new InvalidInput({ field: "area" }));
    const area = input.area;
    const minutes = Math.trunc(input.minutesPerDelivery);
    if (!(minutes >= 1 && minutes <= 10_000))
      return yield* Effect.fail(new InvalidInput({ field: "minutesPerDelivery" }));
    const hourly = Math.round(input.hourlyCostUsd * 1_000_000);
    if (!(Number.isFinite(hourly) && hourly >= 0 && hourly <= 100_000_000_000))
      return yield* Effect.fail(new InvalidInput({ field: "hourlyCostUsd" }));
    return yield* inTenant(store, ctx, async (tx) => {
      await tx.setRoiBaseline({ area, minutesPerDelivery: minutes, hourlyCostMicros: hourly });
      await tx.appendAudit({
        action: "roi.baseline_set",
        targetType: "workspace",
        targetId: ctx.workspaceId,
        data: { area, minutesPerDelivery: minutes, hourlyCostMicros: hourly },
      });
    });
  });

/** Agenda: rotinas com a próxima vez e o histórico recente com a nota de cada execução. */
export const agenda = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => {
    const [routines, runs] = await Promise.all([tx.listRoutines(), tx.listRuns(200)]);
    return { routines, runs };
  });

export const createRoutine = (
  store: TenancyStore,
  ctx: TenantContext,
  input: {
    agentId: string;
    task: string;
    kind: RoutineKind;
    atTime: string | null;
    weekday: number | null;
    everyHours: number | null;
    timezone: string;
    doneWhen: DoneWhen | null;
  },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    const task = input.task.trim();
    if (task.length < 1 || task.length > 2000) return yield* Effect.fail(new InvalidInput({ field: "task" }));
    if (!isTimezone(input.timezone)) return yield* Effect.fail(new InvalidInput({ field: "timezone" }));
    const hourly = input.kind === "hourly";
    const atTime = hourly ? null : input.atTime;
    if (!hourly && (atTime === null || !/^([01]\d|2[0-3]):[0-5]\d$/.test(atTime)))
      return yield* Effect.fail(new InvalidInput({ field: "atTime" }));
    const weekday = input.kind === "weekly" ? input.weekday : null;
    if (input.kind === "weekly" && (weekday === null || weekday < 0 || weekday > 6))
      return yield* Effect.fail(new InvalidInput({ field: "weekday" }));
    const everyHours = hourly ? input.everyHours : null;
    if (hourly && (everyHours === null || everyHours < 1 || everyHours > 168))
      return yield* Effect.fail(new InvalidInput({ field: "everyHours" }));
    const doneWhen = input.doneWhen;
    if (doneWhen !== null && !DEFAULT_TOOLS.some((t) => t.spec.name === doneWhen.tool))
      return yield* Effect.fail(new InvalidInput({ field: "doneWhen" }));
    const schedule = { kind: input.kind, atTime, weekday, everyHours, timezone: input.timezone };
    const routine = yield* inTenant(store, ctx, async (tx) => {
      const created = await tx.insertRoutine({
        agentId: input.agentId,
        task,
        ...schedule,
        nextRunAt: nextRun(schedule, new Date()),
        doneWhen,
      });
      if (created !== null) {
        await tx.appendAudit({
          action: "routine.created",
          targetType: "agent_routine",
          targetId: created.id,
          data: schedule,
        });
      }
      return created;
    });
    if (routine === null) return yield* Effect.fail(new NotFound());
    return routine;
  });

/** Pausar, retomar ou apagar uma rotina. */
export const changeRoutine = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; action: "pause" | "resume" | "delete" },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, async (tx) => {
      const routine = (await tx.listRoutines()).find((r) => r.id === input.id);
      if (routine === undefined) return false;
      if (input.action === "delete") await tx.deleteRoutine(input.id);
      else {
        // Ao retomar, a próxima vez volta a ser calculada a partir de agora (as perdidas na pausa não rodam).
        await tx.updateRoutine(input.id, {
          paused: input.action === "pause",
          nextRunAt: input.action === "resume" ? nextRun(routine, new Date()) : routine.nextRunAt,
        });
      }
      await tx.appendAudit({
        action: `routine.${input.action}d`,
        targetType: "agent_routine",
        targetId: input.id,
        data: {},
      });
      return true;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
  });

/** Rodar agora: uma execução da rotina fora do horário, sem mexer na próxima vez. */
export const runRoutineNow = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const run = yield* inTenant(store, ctx, async (tx) => {
      const routine = (await tx.listRoutines()).find((r) => r.id === id);
      if (routine === undefined) return null;
      if (routine.purpose === "brain_curation") {
        // A passada do Curador: uma execução por sinal que espera; sem nenhum, não há o que rodar.
        const signals = (await waitingSignals(tx)).slice(0, CURATE_LIMIT);
        const [first] = await startCurations(tx, { curatorId: routine.agentId, signals, routineId: id });
        if (first === undefined) return "idle" as const;
        await tx.appendAudit({
          action: "routine.run_now",
          targetType: "agent_routine",
          targetId: id,
          data: { runId: first.id, signals: signals.length },
        });
        return first;
      }
      const budget =
        (await tx.listAgents()).find((a) => a.id === routine.agentId)?.runBudgetMicros ??
        (await tx.getAgentDefaults()).runBudgetMicros;
      const created = await tx.insertRun({
        agentId: routine.agentId,
        input: routine.task,
        budgetMicros: budget,
        doneWhen: routine.doneWhen,
        routineId: routine.id,
      });
      if (created !== null) {
        await tx.appendAudit({
          action: "routine.run_now",
          targetType: "agent_routine",
          targetId: id,
          data: { runId: created.id },
        });
      }
      return created;
    });
    if (run === null) return yield* Effect.fail(new NotFound());
    if (run === "idle") return yield* Effect.fail(new InvalidInput({ field: "signals" }));
    return run;
  });

/** O trabalhador dispara as rotinas vencidas (cada vez uma só, mesmo com vários trabalhadores). */
export async function fireDueRoutines(queue: Pick<RunQueue, "dueRoutines" | "fireRoutine">, now = new Date()) {
  let fired = 0;
  for (const r of await queue.dueRoutines(20)) {
    const next = nextRun(r, now, r.kind === "hourly" ? r.nextRunAt : undefined);
    if ((await queue.fireRoutine(r.id, r.nextRunAt, next)) !== null) fired += 1;
  }
  return fired;
}

export const listFiles = (
  store: TenancyStore,
  ctx: TenantContext,
  filter: { agentId: string | null; query: string | null },
) =>
  inTenant(store, ctx, async (tx) => {
    const files = await tx.listFiles({
      agentId: filter.agentId !== null && UUID.test(filter.agentId) ? filter.agentId : null,
      query: filter.query?.trim() || null,
    });
    const all = await tx.listFiles({ agentId: null, query: null });
    const storage = new Map<string, number>();
    for (const f of all) storage.set(f.agentId, (storage.get(f.agentId) ?? 0) + f.sizeBytes);
    return {
      files,
      storage: {
        totalBytes: all.reduce((n, f) => n + f.sizeBytes, 0),
        byAgent: [...storage.entries()].map(([agentId, bytes]) => ({ agentId, bytes })),
      },
    };
  });

export const getFile = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const file = yield* inTenant(store, ctx, (tx) => tx.getFile(id));
    if (file === null) return yield* Effect.fail(new NotFound());
    return file;
  });

export const deleteFile = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, async (tx) => {
      if (!(await tx.deleteFile(id))) return false;
      await tx.appendAudit({ action: "file.deleted", targetType: "agent_file", targetId: id, data: {} });
      return true;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
  });
