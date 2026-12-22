import { Effect } from "effect";
import type { AgentArea, AgentRecord } from "../harness/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import type { SecretBox } from "../web/types.ts";
import { withShared } from "./access.ts";
import { effortFor, pickModel, rankModels, targetOf, taskCostMicros, workOf } from "./curation.ts";
import { SIMULATED_MODELS } from "./simulated.ts";
import {
  MODEL_TEAMS,
  type ModelConnectionRecord,
  type ModelCredential,
  type ModelEntry,
  type ModelGateway,
  type ModelPick,
  type ModelTeam,
  type ModelVendor,
  type WorkKind,
  type WorkProfile,
} from "./types.ts";

export interface ModelDeps {
  readonly store: TenancyStore;
  readonly gateway: ModelGateway;
  readonly box: SecretBox;
}

const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

/** Entradas que as conexões do workspace e as chaves da instalação alcançam. */
function reachable(gateway: ModelGateway, connections: readonly Pick<ModelConnectionRecord, "vendor" | "models">[]) {
  const ids = new Set([...connections, ...gateway.shared].flatMap((c) => c.models.map((m) => m.id)));
  return gateway.catalog.filter((e) => ids.has(e.id));
}
/** Sem nenhum modelo de verdade, valem os de demonstração. */
const orDemo = (entries: readonly ModelEntry[]) => (entries.length > 0 ? entries : SIMULATED_MODELS);

export interface TeamOption {
  readonly team: ModelTeam;
  readonly pick: ModelPick | null;
}
const teamsFor = (profile: WorkProfile, available: readonly ModelEntry[]): TeamOption[] =>
  MODEL_TEAMS.map((team) => ({ team, pick: pickModel(`team/${team}`, profile, available) }));

const profileOf = (agent: Pick<AgentRecord, "area" | "work">): WorkProfile => ({
  area: agent.area,
  work: agent.work ?? workOf(agent.area),
});

export interface ModelOverview {
  /** Nenhum fornecedor conectado: os agentes rodam em demonstração. */
  readonly demo: boolean;
  readonly defaultTeam: ModelTeam;
  readonly vendors: readonly (ModelVendor & {
    readonly connection: Pick<ModelConnectionRecord, "keyHint" | "checkedAt"> | null;
    /** A instalação oferece este fornecedor para todos. */
    readonly shared: boolean;
    readonly served: number;
  })[];
  readonly catalog: readonly (ModelEntry & { readonly available: boolean })[];
  readonly agents: readonly {
    readonly agent: AgentRecord;
    readonly pick: ModelPick | null;
    readonly teams: readonly TeamOption[];
  }[];
}

/** Tudo o que a tela "Modelos" mostra (spec 131). */
export const modelOverview = (deps: Omit<ModelDeps, "box">, ctx: TenantContext) =>
  Effect.gen(function* () {
    const { connections, defaults, agents } = yield* inTenant(deps.store, ctx, async (tx) => ({
      connections: await tx.listModelConnections(),
      defaults: await tx.getAgentDefaults(),
      agents: await tx.listAgents(),
    }));
    const real = reachable(deps.gateway, connections);
    const available = [...real, ...SIMULATED_MODELS];
    return {
      demo: real.length === 0,
      defaultTeam: defaults.modelTeam,
      vendors: deps.gateway.vendors.map((v) => {
        const own = connections.find((c) => c.vendor === v.id);
        const shared = deps.gateway.shared.find((c) => c.vendor === v.id);
        return {
          ...v,
          connection: own === undefined ? null : { keyHint: own.keyHint, checkedAt: own.checkedAt },
          shared: shared !== undefined,
          served: (own ?? shared)?.models.length ?? 0,
        };
      }),
      catalog: deps.gateway.catalog.map((e) => ({ ...e, available: real.includes(e) })),
      agents: agents.map((agent) => ({
        agent,
        pick: pickModel(agent.model, profileOf(agent), available, defaults.modelTeam),
        teams: teamsFor(profileOf(agent), orDemo(real)),
      })),
    } satisfies ModelOverview;
  });

export interface Suggestion {
  readonly entry: ModelEntry;
  readonly available: boolean;
  readonly taskCostMicros: number;
}

/**
 * A curadoria para um trabalho, antes de o agente existir: os três times com o que está conectado e os melhores do catálogo inteiro, para a
 * pessoa ver o que ganharia conectando outro fornecedor.
 */
export const recommendModels = (
  deps: Omit<ModelDeps, "box">,
  ctx: TenantContext,
  input: { area: AgentArea; work: WorkKind | null; team: ModelTeam },
) =>
  Effect.gen(function* () {
    const connections = yield* inTenant(deps.store, ctx, (tx) => tx.listModelConnections());
    const real = reachable(deps.gateway, connections);
    const profile = profileOf(input);
    const effort = targetOf(input.team, profile).effort;
    return {
      demo: real.length === 0,
      teams: teamsFor(profile, orDemo(real)),
      best: rankModels(input.team, profile, deps.gateway.catalog)
        .slice(0, 4)
        .map(
          (entry): Suggestion => ({
            entry,
            available: real.includes(entry),
            taskCostMicros: taskCostMicros(entry, profile.work, effortFor(entry, effort)),
          }),
        ),
    };
  });

/** Confere a chave com o fornecedor e só então a grava, lacrada (spec 131, US2). */
export const connectModelVendor = (deps: ModelDeps, ctx: TenantContext, input: { vendor: string; key: string }) =>
  Effect.gen(function* () {
    const key = input.key.trim();
    if (!deps.gateway.vendors.some((v) => v.id === input.vendor)) return yield* Effect.fail(new NotFound());
    if (key.length < 8 || key.length > 500 || /\s/.test(key))
      return yield* Effect.fail(new InvalidInput({ field: "key" }));
    const check = yield* Effect.tryPromise({
      try: () => deps.gateway.checkKey(input.vendor, key),
      catch: () => new Unavailable({ cause: "fornecedor de modelo" }),
    });
    if (check.status === "unreachable") return yield* Effect.fail(new Unavailable({ cause: "fornecedor de modelo" }));
    // Chave recusada ou que não alcança nenhum modelo do catálogo: nada é gravado.
    if (check.status === "refused" || check.models.length === 0) return yield* Effect.fail(new Conflict());
    const keySealed = yield* Effect.tryPromise({
      try: () => deps.box.seal(key),
      catch: (cause) => new Unavailable({ cause }),
    });
    return yield* inTenant(deps.store, ctx, async (tx) => {
      const saved = await tx.saveModelConnection({
        vendor: input.vendor,
        keySealed,
        keyHint: key.slice(-4),
        models: check.models,
      });
      await tx.appendAudit({
        action: "model_vendor.connected",
        targetType: "model_connection",
        targetId: saved.id,
        data: { vendor: input.vendor, models: check.models.length },
      });
      return { vendor: saved.vendor, served: saved.models.length };
    });
  });

export const disconnectModelVendor = (store: TenancyStore, ctx: TenantContext, vendor: string) =>
  Effect.gen(function* () {
    const removed = yield* inTenant(store, ctx, async (tx) => {
      const own = (await tx.listModelConnections()).find((c) => c.vendor === vendor);
      if (own === undefined || !(await tx.removeModelConnection(vendor))) return false;
      await tx.appendAudit({
        action: "model_vendor.disconnected",
        targetType: "model_connection",
        targetId: own.id,
        data: { vendor },
      });
      return true;
    });
    if (!removed) return yield* Effect.fail(new NotFound());
    return { vendor };
  });

export const setDefaultTeam = (store: TenancyStore, ctx: TenantContext, team: ModelTeam) =>
  inTenant(store, ctx, async (tx) => {
    const current = await tx.getAgentDefaults();
    await tx.setAgentDefaults({
      area: current.area,
      runBudgetMicros: current.runBudgetMicros,
      modelTeam: team,
      reviewDeliveries: current.reviewDeliveries,
    });
    await tx.appendAudit({
      action: "agent_defaults.updated",
      targetType: "workspace",
      targetId: ctx.workspaceId,
      data: { modelTeam: team },
    });
    return { team };
  });

/** Provedores e entradas do workspace para uma chamada avulsa (rascunho e teste do agente). Sem chave, devolve vazio. */
export const workspaceModels = (deps: ModelDeps, ctx: TenantContext) =>
  Effect.gen(function* () {
    const connections = yield* inTenant(deps.store, ctx, (tx) => tx.listModelConnections());
    const own = yield* Effect.tryPromise({
      try: () =>
        Promise.all(
          connections.map(
            async (c): Promise<ModelCredential> => ({
              vendor: c.vendor,
              key: await deps.box.open(c.keySealed),
              models: c.models,
            }),
          ),
        ),
      catch: (cause) => new Unavailable({ cause }),
    });
    const providers = deps.gateway.providers(withShared(own, deps.gateway.shared));
    return { providers, entries: providers.flatMap((p) => p.entries ?? []) };
  });
