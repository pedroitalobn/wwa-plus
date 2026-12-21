import { Effect } from "effect";
import type { RunStatus } from "../harness/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { ENTITY_KINDS, type EntityKind, type MapReceipt } from "./types.ts";

/**
 * Mapa Vivo (spec 100): lente Conhecimento (entidades, fatos e ligações com recibo) e lente Trabalho (que agentes trabalham em cada
 * entidade: execuções ativas ou das últimas 24 horas que citam o nome dela ou que propuseram algo sobre ela). Ler e afirmar exigem
 * `agents.run`; aceitar ou recusar propostas de agentes exige `agents.manage` (a rota confere).
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WORK_WINDOW_MS = 24 * 3_600_000;
const ACTIVE: ReadonlySet<RunStatus> = new Set(["queued", "running", "awaiting_approval"]);
export const isEntityKind = (v: string): v is EntityKind => (ENTITY_KINDS as readonly string[]).includes(v);

/** O que aparece para a pessoa: aceito ou esperando revisão. */
export const isVisible = <T extends MapReceipt>(x: T): x is T & { status: "accepted" | "proposed" } =>
  x.status === "accepted" || x.status === "proposed";

/** Um agente trabalhando numa entidade (lente Trabalho). */
export interface MapWork {
  readonly entityId: string;
  readonly agentId: string;
  readonly runId: string;
  readonly status: RunStatus;
  readonly task: string;
  readonly active: boolean;
}

export const getMap = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => {
    const now = Date.now();
    const [entities, facts, links, agents, runs] = await Promise.all([
      tx.listMapEntities(),
      tx.listMapFacts(),
      tx.listMapLinks(),
      tx.listAgents(),
      tx.listLiveRuns(new Date(now - WORK_WINDOW_MS)),
    ]);
    const visibleFacts = facts.filter(isVisible);
    const visibleLinks = links.filter(isVisible);
    const recent = runs.filter((r) => ACTIVE.has(r.status) || now - r.createdAt.getTime() <= WORK_WINDOW_MS);
    const work: MapWork[] = [];
    for (const e of entities) {
      const name = e.name.toLowerCase();
      const proposedBy = new Set(
        [
          ...visibleFacts.filter((f) => f.entityId === e.id),
          ...visibleLinks.filter((l) => l.fromId === e.id || l.toId === e.id),
        ]
          .map((x) => x.runId)
          .filter((id): id is string => id !== null),
      );
      for (const r of recent) {
        if (!(r.input.toLowerCase().includes(name) || proposedBy.has(r.id))) continue;
        work.push({
          entityId: e.id,
          agentId: r.agentId,
          runId: r.id,
          status: r.status,
          task: r.input,
          active: ACTIVE.has(r.status),
        });
      }
    }
    return {
      entities,
      facts: visibleFacts,
      links: visibleLinks,
      agents: agents.map((a) => ({ id: a.id, name: a.name, area: a.area })),
      work,
    };
  });

/** Pessoa afirma: a entidade (criada se não existe) e, opcionalmente, um fato sobre ela. */
export const addEntity = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { kind: string; name: string; fact: string | null },
) =>
  Effect.gen(function* () {
    if (!isEntityKind(input.kind)) return yield* Effect.fail(new InvalidInput({ field: "kind" }));
    const kind = input.kind;
    const name = input.name.trim();
    if (name.length < 1 || name.length > 120) return yield* Effect.fail(new InvalidInput({ field: "name" }));
    const fact = input.fact?.trim() || null;
    if (fact !== null && fact.length > 500) return yield* Effect.fail(new InvalidInput({ field: "fact" }));
    return yield* inTenant(store, ctx, async (tx) => {
      const entity = await tx.upsertMapEntity(kind, name);
      await tx.appendAudit({
        action: "map.entity_added",
        targetType: "map_entity",
        targetId: entity.id,
        data: { kind },
      });
      if (fact !== null) {
        await tx.insertMapFact(entity.id, fact);
        await tx.appendAudit({ action: "map.fact_added", targetType: "map_entity", targetId: entity.id, data: {} });
      }
      return entity;
    });
  });

export const addLink = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { fromId: string; relation: string; toId: string },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.fromId) || !UUID.test(input.toId)) return yield* Effect.fail(new NotFound());
    const relation = input.relation.trim();
    if (relation.length < 1 || relation.length > 80 || input.fromId === input.toId)
      return yield* Effect.fail(new InvalidInput({ field: "relation" }));
    const r = yield* inTenant(store, ctx, async (tx) => {
      const link = await tx.insertMapLink(input.fromId, input.toId, relation);
      if (link === null || link === "duplicate") return link;
      await tx.appendAudit({
        action: "map.link_added",
        targetType: "map_entity",
        targetId: input.fromId,
        data: { relation },
      });
      return link;
    });
    if (r === null) return yield* Effect.fail(new NotFound());
    if (r === "duplicate") return yield* Effect.fail(new InvalidInput({ field: "relation" }));
    return r;
  });

/** Aceitar ou recusar uma proposta de agente (fato ou ligação). */
export const decideProposal = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { kind: "fact" | "link"; id: string; decision: "accepted" | "rejected" },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, async (tx) => {
      if (!(await tx.decideMapItem(input.kind, input.id, input.decision))) return false;
      await tx.appendAudit({
        action: input.decision === "accepted" ? "map.proposal_accepted" : "map.proposal_rejected",
        targetType: input.kind === "fact" ? "map_fact" : "map_link",
        targetId: input.id,
        data: {},
      });
      return true;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
  });
