import { Effect } from "effect";
import { usdToMicros } from "../harness/pricing.ts";
import { isAgentArea } from "../harness/types.ts";
import type { ModelTeam } from "../models/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { PINNED_CHARACTERS } from "./notes.ts";

/**
 * Padrões dos agentes e memória (spec 147). Ler exige `agents.run`; mudar, `agents.manage` (a rota confere). Toda mudança feita por
 * pessoas vai para a auditoria; o "esquecer" não guarda o termo esquecido.
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const budgetOf = (usd: number | null) => {
  if (usd === null) return { ok: true as const, micros: null };
  const micros = usdToMicros(usd);
  return Number.isFinite(micros) && micros >= 1 && micros <= 1_000_000_000
    ? { ok: true as const, micros }
    : { ok: false as const };
};

export const getAgentDefaults = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => {
    const [defaults, agents] = await Promise.all([tx.getAgentDefaults(), tx.listAgents()]);
    return { defaults, agents };
  });

export const setAgentDefaults = (
  store: TenancyStore,
  ctx: TenantContext,
  input: {
    area: string;
    runBudgetUsd: number | null;
    modelTeam?: ModelTeam | undefined;
    reviewDeliveries?: boolean | undefined;
  },
) =>
  Effect.gen(function* () {
    if (!isAgentArea(input.area)) return yield* Effect.fail(new InvalidInput({ field: "area" }));
    const area = input.area;
    const budget = budgetOf(input.runBudgetUsd);
    if (!budget.ok) return yield* Effect.fail(new InvalidInput({ field: "runBudgetUsd" }));
    return yield* inTenant(store, ctx, async (tx) => {
      const current = await tx.getAgentDefaults();
      const modelTeam = input.modelTeam ?? current.modelTeam;
      const reviewDeliveries = input.reviewDeliveries ?? current.reviewDeliveries;
      const saved = await tx.setAgentDefaults({ area, runBudgetMicros: budget.micros, modelTeam, reviewDeliveries });
      await tx.appendAudit({
        action: "agent_defaults.updated",
        targetType: "workspace",
        targetId: ctx.workspaceId,
        data: { area, runBudgetMicros: budget.micros, modelTeam, reviewDeliveries },
      });
      return saved;
    });
  });

/** Orçamento próprio do agente; `null` volta a seguir o padrão. */
export const setAgentBudget = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { agentId: string; runBudgetUsd: number | null },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    const budget = budgetOf(input.runBudgetUsd);
    if (!budget.ok) return yield* Effect.fail(new InvalidInput({ field: "runBudgetUsd" }));
    const ok = yield* inTenant(store, ctx, async (tx) => {
      if (!(await tx.setAgentRunBudget(input.agentId, budget.micros))) return false;
      await tx.appendAudit({
        action: "agent.budget_changed",
        targetType: "agent",
        targetId: input.agentId,
        data: { runBudgetMicros: budget.micros },
      });
      return true;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
  });

export const listMemories = (
  store: TenancyStore,
  ctx: TenantContext,
  filter: { agentId: string | null; query: string | null },
) =>
  inTenant(store, ctx, (tx) =>
    tx.listMemories({
      agentId: filter.agentId !== null && UUID.test(filter.agentId) ? filter.agentId : null,
      query: filter.query?.trim() || null,
    }),
  );

const validContent = (content: string) => content.trim().length >= 1 && content.trim().length <= 2000;

export const addMemory = (store: TenancyStore, ctx: TenantContext, input: { agentId: string; content: string }) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    if (!validContent(input.content)) return yield* Effect.fail(new InvalidInput({ field: "content" }));
    const saved = yield* inTenant(store, ctx, async (tx) => {
      const memory = await tx.insertMemory(input.agentId, input.content.trim());
      if (memory !== null) {
        await tx.appendAudit({
          action: "memory.added",
          targetType: "agent_memory",
          targetId: memory.id,
          data: { agentId: input.agentId },
        });
      }
      return memory;
    });
    if (saved === null) return yield* Effect.fail(new NotFound());
    return saved;
  });

export const correctMemory = (store: TenancyStore, ctx: TenantContext, input: { id: string; content: string }) =>
  Effect.gen(function* () {
    if (!UUID.test(input.id)) return yield* Effect.fail(new NotFound());
    if (!validContent(input.content)) return yield* Effect.fail(new InvalidInput({ field: "content" }));
    const saved = yield* inTenant(store, ctx, async (tx) => {
      const memory = await tx.updateMemory(input.id, input.content.trim());
      if (memory !== null) {
        await tx.appendAudit({
          action: "memory.corrected",
          targetType: "agent_memory",
          targetId: memory.id,
          data: { agentId: memory.agentId },
        });
      }
      return memory;
    });
    if (saved === null) return yield* Effect.fail(new NotFound());
    return saved;
  });

/** "Sempre lembrar" (spec 170). O que está marcado precisa caber nas instruções. */
export const pinMemory = (store: TenancyStore, ctx: TenantContext, input: { id: string; pinned: boolean }) =>
  Effect.gen(function* () {
    if (!UUID.test(input.id)) return yield* Effect.fail(new NotFound());
    const saved = yield* inTenant(store, ctx, async (tx) => {
      const memory = await tx.pinMemory(input.id, input.pinned, PINNED_CHARACTERS);
      if (memory !== null && memory !== "full") {
        await tx.appendAudit({
          action: input.pinned ? "memory.pinned" : "memory.unpinned",
          targetType: "agent_memory",
          targetId: memory.id,
          data: { agentId: memory.agentId },
        });
      }
      return memory;
    });
    if (saved === "full") return yield* Effect.fail(new InvalidInput({ field: "pinned" }));
    if (saved === null) return yield* Effect.fail(new NotFound());
    return saved;
  });

export const deleteMemory = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, async (tx) => {
      if (!(await tx.deleteMemory(id))) return false;
      await tx.appendAudit({ action: "memory.deleted", targetType: "agent_memory", targetId: id, data: {} });
      return true;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
  });

/** "Esquecer" do titular (LGPD/GDPR): apaga o termo de todas as memórias do workspace e ambiente; a auditoria guarda só a contagem. */
export const forgetEverywhere = (store: TenancyStore, ctx: TenantContext, term: string) =>
  Effect.gen(function* () {
    const text = term.trim();
    if (text.length < 3 || text.length > 200) return yield* Effect.fail(new InvalidInput({ field: "term" }));
    return yield* inTenant(store, ctx, async (tx) => {
      const forgotten = await tx.forgetMemories(text);
      await tx.appendAudit({
        action: "memory.forgotten",
        targetType: "workspace",
        targetId: ctx.workspaceId,
        data: { count: forgotten },
      });
      return forgotten;
    });
  });
