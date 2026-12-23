import { Effect } from "effect";
import { parseChoice } from "../models/curation.ts";
import { SIMULATED_MODELS } from "../models/simulated.ts";
import type { WorkKind } from "../models/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import { usdToMicros } from "./pricing.ts";
import { DEFAULT_TOOLS } from "./tools.ts";
import { type Autonomy, type DoneWhen, isAgentArea } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

/** Cria um agente no workspace e ambiente (quem chama já passou por `agents.manage`). */
export const createAgent = (
  store: TenancyStore,
  ctx: TenantContext,
  input: {
    name: string;
    instructions: string;
    /** `fornecedor/modelo` ou `team/<time>` (spec 131); sem escolha, o time padrão do workspace. */
    model?: string | undefined;
    area?: string | null | undefined;
    work?: WorkKind | null | undefined;
    autonomy?: Autonomy | undefined;
    /** Conexões do workspace que o agente pode usar (spec 138). */
    connectionIds?: readonly string[] | undefined;
  },
  /** Modelos que existem no catálogo, além dos de demonstração. */
  known: readonly string[] = [],
) =>
  Effect.gen(function* () {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) return yield* Effect.fail(new InvalidInput({ field: "name" }));
    if (input.instructions.length > 20000) return yield* Effect.fail(new InvalidInput({ field: "instructions" }));
    const model = input.model ?? "team/default";
    if (!isKnownChoice(model, known)) return yield* Effect.fail(new InvalidInput({ field: "model" }));
    const connectionIds = [...new Set(input.connectionIds ?? [])];
    const chosen = input.area ?? null;
    if (chosen !== null && !isAgentArea(chosen)) return yield* Effect.fail(new InvalidInput({ field: "area" }));
    const created = yield* inTenant(store, ctx, async (tx) => {
      if (!(await usableConnections(tx, connectionIds))) return null;
      // Sem área escolhida, vale o padrão do workspace (spec 147).
      const area = chosen ?? (await tx.getAgentDefaults()).area;
      const agent = await tx.insertAgent({
        name,
        instructions: input.instructions,
        model,
        area,
        work: input.work ?? null,
        autonomy: input.autonomy ?? "undoable",
      });
      if (connectionIds.length > 0) await tx.setAgentConnections(agent.id, connectionIds);
      await tx.appendAudit({
        action: "agent.created",
        targetType: "agent",
        targetId: agent.id,
        data: { model: agent.model, area: agent.area, autonomy: agent.autonomy, connections: connectionIds.length },
      });
      return agent;
    });
    if (created === null) return yield* Effect.fail(new InvalidInput({ field: "connectionIds" }));
    return created;
  });

const isKnownChoice = (choice: string, known: readonly string[]) => {
  const parsed = parseChoice(choice);
  if (parsed === null) return false;
  return "team" in parsed || known.includes(parsed.id) || SIMULATED_MODELS.some((m) => m.id === parsed.id);
};

/** Só conexões do workspace podem ser dadas a um agente; a pessoal continua da pessoa (spec 138, FR-003). */
async function usableConnections(tx: TenantTx, ids: readonly string[]) {
  if (ids.length === 0) return true;
  const connections = await tx.listMcpConnections();
  return ids.every((id) => connections.some((c) => c.id === id && c.scope === "workspace" && c.status !== "revoked"));
}

/** Troca o modelo ou o time de um agente (spec 131); vale a partir da próxima execução. */
export const setAgentModel = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { agentId: string; model: string },
  known: readonly string[] = [],
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    if (!isKnownChoice(input.model, known)) return yield* Effect.fail(new InvalidInput({ field: "model" }));
    const agent = yield* inTenant(store, ctx, async (tx) => {
      const saved = await tx.updateAgent(input.agentId, { model: input.model });
      if (saved !== null)
        await tx.appendAudit({
          action: "agent.model_changed",
          targetType: "agent",
          targetId: saved.id,
          data: { model: saved.model },
        });
      return saved;
    });
    if (agent === null) return yield* Effect.fail(new NotFound());
    return agent;
  });

/** Liga ou desliga a revisão cruzada das entregas do agente (spec 132). A das ações sem desfazer não tem como desligar. */
export const setAgentReview = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { agentId: string; reviewDeliveries: boolean },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    const agent = yield* inTenant(store, ctx, async (tx) => {
      const saved = await tx.updateAgent(input.agentId, { reviewDeliveries: input.reviewDeliveries });
      if (saved !== null)
        await tx.appendAudit({
          action: "agent.review_changed",
          targetType: "agent",
          targetId: saved.id,
          data: { reviewDeliveries: saved.reviewDeliveries },
        });
      return saved;
    });
    if (agent === null) return yield* Effect.fail(new NotFound());
    return agent;
  });

/** Define os apps que o agente pode usar (spec 138). */
export const setAgentConnections = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { agentId: string; connectionIds: readonly string[] },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    const ids = [...new Set(input.connectionIds)];
    const result = yield* inTenant(store, ctx, async (tx) => {
      if (!(await usableConnections(tx, ids))) return "invalid" as const;
      if (!(await tx.setAgentConnections(input.agentId, ids))) return "not_found" as const;
      await tx.appendAudit({
        action: "agent.connections_changed",
        targetType: "agent",
        targetId: input.agentId,
        data: { connections: ids },
      });
      return "ok" as const;
    });
    if (result === "invalid") return yield* Effect.fail(new InvalidInput({ field: "connectionIds" }));
    if (result === "not_found") return yield* Effect.fail(new NotFound());
    return { agentId: input.agentId, connectionIds: ids };
  });

export const listAgentConnections = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listAgentConnections());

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

/** Partes em que o Chefe dividiu a execução (spec 102). Quem vê a execução vê as partes. */
export const listParts = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const parts = yield* inTenant(store, ctx, async (tx) => ((await tx.getRun(id)) === null ? null : tx.listParts(id)));
    if (parts === null) return yield* Effect.fail(new NotFound());
    return parts;
  });

/** Função e responsável de um agente no organograma (spec 133). O responsável é sempre uma pessoa da organização. */
export const setAgentProfile = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { agentId: string; title?: string | null | undefined; responsibleUserId?: string | undefined },
) =>
  Effect.gen(function* () {
    const { agentId, responsibleUserId } = input;
    if (!UUID.test(agentId)) return yield* Effect.fail(new NotFound());
    const title = input.title === undefined ? undefined : input.title?.trim() || null;
    if (title != null && title.length > 120) return yield* Effect.fail(new InvalidInput({ field: "title" }));
    if (responsibleUserId !== undefined && !UUID.test(responsibleUserId))
      return yield* Effect.fail(new InvalidInput({ field: "responsibleUserId" }));
    const agent = (yield* inTenant(store, ctx, (tx) => tx.listAgents())).find((a) => a.id === agentId);
    const memberId = agent?.memberId ?? null;
    if (memberId === null) return yield* Effect.fail(new NotFound());
    const result = yield* Effect.tryPromise({
      try: () =>
        store.inDirectory(ctx.userId, ctx.organizationId, async (tx) => {
          const changed = await tx.updateAgentMember({
            memberId,
            ...(title === undefined ? {} : { title }),
            ...(responsibleUserId === undefined ? {} : { responsibleUserId }),
          });
          if (changed === "ok")
            await tx.appendAudit({
              action: "directory.agent_updated",
              targetType: "member",
              targetId: memberId,
              data: { agentId, title, responsibleUserId },
            });
          return changed;
        }),
      catch: (cause) => new Unavailable({ cause }),
    });
    if (result === null || result === "not_found") return yield* Effect.fail(new NotFound());
    if (result === "not_person") return yield* Effect.fail(new InvalidInput({ field: "responsibleUserId" }));
    return { agentId };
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
