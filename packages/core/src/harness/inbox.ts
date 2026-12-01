import { Effect } from "effect";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import { deliver } from "./conversations.ts";

/**
 * Inbox e handoff (spec 015): a pessoa assume a conversa (o turno ativo do agente para), responde como pessoa e devolve ao agente, que
 * retoma com a troca no histórico. Quem chama já passou por `agents.run`.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

type Outcome<A> = { kind: "ok"; value: A } | { kind: "not_found" } | { kind: "conflict" };
const settle = <A>(effect: Effect.Effect<Outcome<A>, Unavailable>) =>
  Effect.gen(function* () {
    const r = yield* effect;
    if (r.kind === "not_found") return yield* Effect.fail(new NotFound());
    if (r.kind === "conflict") return yield* Effect.fail(new Conflict());
    return r.value;
  });

export const listInbox = (store: TenancyStore, ctx: TenantContext) => inTenant(store, ctx, (tx) => tx.listInbox());

/** Assume a conversa: ninguém mais responde por ela e o turno ativo do agente é cancelado. Assumir de novo a própria é idempotente. */
export const takeConversation = (store: TenancyStore, ctx: TenantContext, id: string) =>
  UUID.test(id)
    ? settle(
        inTenant(store, ctx, async (tx): Promise<Outcome<{ id: string }>> => {
          const c = await tx.getConversation(id);
          if (c === null) return { kind: "not_found" };
          if (c.handledBy === ctx.userId) return { kind: "ok", value: { id } };
          const set = await tx.setConversationHandler(id, ctx.userId);
          if (set !== "ok") return { kind: set };
          const active = await tx.activeConversationRun(id);
          if (active !== null) await tx.requestCancel(active.id);
          await tx.appendAudit({ action: "conversation.taken", targetType: "conversation", targetId: id });
          return { kind: "ok", value: { id } };
        }),
      )
    : Effect.fail(new NotFound());

/** Responde como pessoa; só quem assumiu responde (o banco confere de novo). */
export const replyAsPerson = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { conversationId: string; body: string },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.conversationId)) return yield* Effect.fail(new NotFound());
    const body = input.body.trim();
    if (body.length < 1 || body.length > 20000) return yield* Effect.fail(new InvalidInput({ field: "body" }));
    return yield* settle(
      inTenant(store, ctx, async (tx): Promise<Outcome<{ id: string }>> => {
        const c = await tx.getConversation(input.conversationId);
        if (c === null) return { kind: "not_found" };
        if (c.handledBy !== ctx.userId) return { kind: "conflict" };
        const m = await tx.insertQueuedMessage({
          conversationId: c.id,
          body,
          status: "sent",
          runId: null,
          kind: "reply",
        });
        return { kind: "ok", value: { id: m.id } };
      }),
    );
  });

/** Devolve ao agente: se havia mensagem esperando na fila, ela vira o próximo turno (com a troca da pessoa no histórico). */
export const releaseConversation = (store: TenancyStore, ctx: TenantContext, id: string) =>
  UUID.test(id)
    ? settle(
        inTenant(store, ctx, async (tx): Promise<Outcome<{ id: string; runId: string | null }>> => {
          const c = await tx.getConversation(id);
          if (c === null) return { kind: "not_found" };
          const set = await tx.setConversationHandler(id, null);
          if (set !== "ok") return { kind: set };
          await tx.appendAudit({ action: "conversation.released", targetType: "conversation", targetId: id });
          const next = (await tx.listQueue(id)).find((m) => m.status === "queued");
          if (next === undefined || (await tx.activeConversationRun(id)) !== null)
            return { kind: "ok", value: { id, runId: null } };
          await tx.updateQueuedMessage(next.id, { status: "removed" });
          const sent = await deliver(tx, { ...c, handledBy: null }, next.body, "queue");
          return { kind: "ok", value: { id, runId: sent.runId } };
        }),
      )
    : Effect.fail(new NotFound());
