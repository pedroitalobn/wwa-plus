import { Effect } from "effect";
import { Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import type { DoneForMeItem } from "./types.ts";

/** Visões de convivência (spec 134). Quem chama já passou por `agents.run`. */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

export type DoneForMeGroup = "waiting" | "in_progress" | "done" | "other";
export const groupOf = (item: DoneForMeItem): DoneForMeGroup => {
  const s = item.run.status;
  if (s === "awaiting_approval" || s === "escalated") return "waiting";
  if (s === "queued" || s === "running") return "in_progress";
  if (s === "completed") return "done";
  return "other";
};

/** Feito para mim: tudo o que agentes fizeram a pedido da pessoa (inclusive delegado em nome dela), com o custo somado. */
export const doneForMe = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listRunsRequestedBy(ctx.userId, 100)).pipe(
    Effect.map((items) => ({
      items,
      totals: {
        waiting: items.filter((i) => groupOf(i) === "waiting").length,
        inProgress: items.filter((i) => groupOf(i) === "in_progress").length,
        done: items.filter((i) => groupOf(i) === "done").length,
        spentMicros: items.reduce((n, i) => n + i.run.spentMicros, 0),
      },
    })),
  );

/** Meus agentes: os agentes pelos quais a pessoa responde no diretório. */
export const myAgents = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listAgentStats()).pipe(
    Effect.map((stats) => stats.filter((s) => s.responsibleUserId === ctx.userId)),
  );

/** Atividade de cada membro do diretório neste workspace e ambiente (página do time). */
export const memberActivity = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listMemberActivity());
