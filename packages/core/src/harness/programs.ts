import { Effect } from "effect";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import { usdToMicros } from "./pricing.ts";
import { DEFAULT_TOOLS } from "./tools.ts";
import { type DoneWhen, isAgentArea, MODEL_CATALOG } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

/** Cria um agente no workspace e ambiente (quem chama já passou por `agents.manage`). */
export const createAgent = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { name: string; instructions: string; model: string; area?: string | null | undefined },
) =>
  Effect.gen(function* () {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) return yield* Effect.fail(new InvalidInput({ field: "name" }));
    if (input.instructions.length > 20000) return yield* Effect.fail(new InvalidInput({ field: "instructions" }));
    if (!(MODEL_CATALOG as readonly string[]).includes(input.model))
      return yield* Effect.fail(new InvalidInput({ field: "model" }));
    const chosen = input.area ?? null;
    if (chosen !== null && !isAgentArea(chosen)) return yield* Effect.fail(new InvalidInput({ field: "area" }));
    return yield* inTenant(store, ctx, async (tx) => {
      // Sem área escolhida, vale o padrão do workspace (spec 147).
      const area = chosen ?? (await tx.getAgentDefaults()).area;
      const agent = await tx.insertAgent({ name, instructions: input.instructions, model: input.model, area });
      await tx.appendAudit({
        action: "agent.created",
        targetType: "agent",
        targetId: agent.id,
        data: { model: agent.model, area: agent.area },
      });
      return agent;
    });
  });

export const listAgents = (store: TenancyStore, ctx: TenantContext) => inTenant(store, ctx, (tx) => tx.listAgents());

/** Põe uma execução na fila (quem chama já passou por `agents.run`); o trabalhador pega e executa. */
export const startRun = (
  store: TenancyStore,
  ctx: TenantContext,
  input: {
    agentId: string;
    input: string;
    budgetUsd?: number | null | undefined;
    doneWhen?: DoneWhen | null | undefined;
  },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    const text = input.input.trim();
    if (text.length < 1 || text.length > 20000) return yield* Effect.fail(new InvalidInput({ field: "input" }));
    // Teto de gasto da execução (spec 043): de US$ 0,000001 a US$ 1.000, guardado em micro-dólares inteiros.
    const budgetMicros = input.budgetUsd == null ? null : usdToMicros(input.budgetUsd);
    if (budgetMicros !== null && !(Number.isFinite(budgetMicros) && budgetMicros >= 1 && budgetMicros <= 1_000_000_000))
      return yield* Effect.fail(new InvalidInput({ field: "budgetUsd" }));
    // "Concluído quando" (spec 110): ferramenta conhecida do harness e um texto a encontrar no resultado.
    const doneWhen =
      input.doneWhen == null ? null : { tool: input.doneWhen.tool, contains: input.doneWhen.contains.trim() };
    if (
      doneWhen !== null &&
      (!DEFAULT_TOOLS.some((t) => t.spec.name === doneWhen.tool) ||
        doneWhen.contains.length < 1 ||
        doneWhen.contains.length > 200)
    )
      return yield* Effect.fail(new InvalidInput({ field: "doneWhen" }));
    const run = yield* inTenant(store, ctx, async (tx) => {
      // Sem teto no pedido: o orçamento próprio do agente ou o padrão do workspace (spec 147).
      const budget =
        budgetMicros ??
        (await tx.listAgents()).find((a) => a.id === input.agentId)?.runBudgetMicros ??
        (await tx.getAgentDefaults()).runBudgetMicros;
      const created = await tx.insertRun({ agentId: input.agentId, input: text, budgetMicros: budget, doneWhen });
      if (created !== null) {
        await tx.appendAudit({
          action: "run.started",
          targetType: "run",
          targetId: created.id,
          data: { agentId: input.agentId, budgetMicros: budget, doneWhen },
        });
      }
      return created;
    });
    if (run === null) return yield* Effect.fail(new NotFound());
    return run;
  });

export const listRuns = (store: TenancyStore, ctx: TenantContext) => inTenant(store, ctx, (tx) => tx.listRuns(50));

export const getRun = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const run = yield* inTenant(store, ctx, (tx) => tx.getRun(id));
    if (run === null) return yield* Effect.fail(new NotFound());
    return run;
  });

export const cancelRun = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, async (tx) => {
      const done = await tx.requestCancel(id);
      if (done) await tx.appendAudit({ action: "run.cancel_requested", targetType: "run", targetId: id });
      return done;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
    return { id };
  });

/** Pedidos de aprovação pendentes no workspace e ambiente (spec 111). */
export const listApprovals = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listApprovals());

/**
 * Decide um pedido (quem chama já passou por `agents.manage`). O banco grava a decisão no diário, audita com a pessoa como autora e
 * devolve a execução à fila; aprovar roda a ação uma vez, recusar não roda nada.
 */
export const decideApproval = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; decision: "approved" | "refused" },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.id)) return yield* Effect.fail(new NotFound());
    const result = yield* inTenant(store, ctx, (tx) => tx.decideApproval(input.id, input.decision));
    if (result === "not_found") return yield* Effect.fail(new NotFound());
    if (result === "already_decided") return yield* Effect.fail(new Conflict());
    return { id: input.id, decision: input.decision };
  });
