import { Effect } from "effect";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";

/**
 * Conversas com agentes e fila de mensagens (spec 152). Cada mensagem enviada vira um turno (execução); com um turno ativo, a mensagem é
 * direcionada a ele (se está rodando) ou espera na fila, que a pessoa edita, reordena, apaga ou envia agora. Quem chama já passou por
 * `agents.run`.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

export type Delivery = "queue" | "steer";

/** Resultado de enviar: começou um turno, foi direcionado ao turno em andamento ou entrou na fila (com o motivo, se pediu direcionar). */
export interface SendOutcome {
  /** `held`: a conversa está com uma pessoa (spec 015), a mensagem fica com ela e não vira turno. */
  readonly outcome: "started" | "steered" | "queued" | "held";
  readonly runId: string | null;
  readonly messageId: string | null;
  readonly reason: "not_running" | "awaiting_approval" | null;
}

export const listConversations = (store: TenancyStore, ctx: TenantContext, agentId: string | null) =>
  agentId !== null && !UUID.test(agentId)
    ? Effect.succeed([])
    : inTenant(store, ctx, (tx) => tx.listConversations(agentId));

export const createConversation = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { agentId: string; title: string; delivery: Delivery },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.agentId)) return yield* Effect.fail(new NotFound());
    const title = input.title.trim();
    if (title.length < 1 || title.length > 120) return yield* Effect.fail(new InvalidInput({ field: "title" }));
    const created = yield* inTenant(store, ctx, async (tx) => {
      const c = await tx.insertConversation({ agentId: input.agentId, title, delivery: input.delivery });
      if (c !== null)
        await tx.appendAudit({ action: "conversation.created", targetType: "conversation", targetId: c.id });
      return c;
    });
    if (created === null) return yield* Effect.fail(new NotFound());
    return created;
  });

export const getConversation = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const found = yield* inTenant(store, ctx, async (tx) => {
      const conversation = await tx.getConversation(id);
      if (conversation === null) return null;
      return {
        conversation,
        runs: await tx.listConversationRuns(id),
        queue: await tx.listQueue(id),
        exchanges: await tx.listExchanges(id),
      };
    });
    if (found === null) return yield* Effect.fail(new NotFound());
    return found;
  });

/** Começa um turno com o texto, ou direciona/enfileira se a conversa já tem um turno ativo. */
export async function deliver(
  tx: TenantTx,
  conversation: { id: string; agentId: string; delivery: Delivery; handledBy: string | null },
  body: string,
  mode: Delivery,
): Promise<SendOutcome> {
  if (conversation.handledBy !== null) {
    const message = await tx.insertQueuedMessage({
      conversationId: conversation.id,
      body,
      status: "held",
      runId: null,
    });
    return { outcome: "held", runId: null, messageId: message.id, reason: null };
  }
  const active = await tx.activeConversationRun(conversation.id);
  if (active === null) {
    const run = await tx.insertRun({
      agentId: conversation.agentId,
      input: body,
      budgetMicros: null,
      doneWhen: null,
      conversationId: conversation.id,
    });
    if (run === null) throw new Error("agente da conversa não existe mais");
    const message = await tx.insertQueuedMessage({
      conversationId: conversation.id,
      body,
      status: "started",
      runId: run.id,
    });
    return { outcome: "started", runId: run.id, messageId: message.id, reason: null };
  }
  if (mode === "steer" && active.status === "running") {
    const message = await tx.insertQueuedMessage({
      conversationId: conversation.id,
      body,
      status: "steer_pending",
      runId: null,
    });
    return { outcome: "steered", runId: active.id, messageId: message.id, reason: null };
  }
  const message = await tx.insertQueuedMessage({
    conversationId: conversation.id,
    body,
    status: "queued",
    runId: null,
  });
  const reason =
    mode === "steer" ? (active.status === "awaiting_approval" ? "awaiting_approval" : "not_running") : null;
  return { outcome: "queued", runId: active.id, messageId: message.id, reason };
}

export const sendMessage = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { conversationId: string; body: string; mode?: Delivery | null | undefined },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.conversationId)) return yield* Effect.fail(new NotFound());
    const body = input.body.trim();
    if (body.length < 1 || body.length > 20000) return yield* Effect.fail(new InvalidInput({ field: "body" }));
    const result = yield* inTenant(store, ctx, async (tx) => {
      const conversation = await tx.getConversation(input.conversationId);
      if (conversation === null) return null;
      return deliver(tx, conversation, body, input.mode ?? conversation.delivery);
    });
    if (result === null) return yield* Effect.fail(new NotFound());
    return result;
  });

/** Operação numa mensagem que está na fila: `NotFound` se não existe aqui; `Conflict` se já saiu da fila. */
const onQueued = <A>(
  store: TenancyStore,
  ctx: TenantContext,
  id: string,
  work: (tx: TenantTx, message: { id: string; conversationId: string; body: string; position: number }) => Promise<A>,
) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const result = yield* inTenant(store, ctx, async (tx) => {
      const message = await tx.getQueuedMessage(id);
      if (message === null) return { kind: "not_found" as const };
      if (message.status !== "queued") return { kind: "conflict" as const };
      return { kind: "ok" as const, value: await work(tx, message) };
    });
    if (result.kind === "not_found") return yield* Effect.fail(new NotFound());
    if (result.kind === "conflict") return yield* Effect.fail(new Conflict());
    return result.value;
  });

export const editQueuedMessage = (store: TenancyStore, ctx: TenantContext, input: { id: string; body: string }) =>
  Effect.gen(function* () {
    const body = input.body.trim();
    if (body.length < 1 || body.length > 20000) return yield* Effect.fail(new InvalidInput({ field: "body" }));
    return yield* onQueued(store, ctx, input.id, async (tx, m) => {
      await tx.updateQueuedMessage(m.id, { body });
      return { id: m.id };
    });
  });

export const removeQueuedMessage = (store: TenancyStore, ctx: TenantContext, id: string) =>
  onQueued(store, ctx, id, async (tx, m) => {
    await tx.updateQueuedMessage(m.id, { status: "removed" });
    return { id: m.id };
  });

/** Troca de lugar com a vizinha de cima ou de baixo na fila (nada muda na ponta). */
export const moveQueuedMessage = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; direction: "up" | "down" },
) =>
  onQueued(store, ctx, input.id, async (tx, m) => {
    const waiting = (await tx.listQueue(m.conversationId)).filter((x) => x.status === "queued");
    const index = waiting.findIndex((x) => x.id === m.id);
    const other = waiting[input.direction === "up" ? index - 1 : index + 1];
    if (other === undefined) return { id: m.id };
    const [a, b] =
      other.position === m.position
        ? [m.position + (input.direction === "up" ? 1 : -1), m.position]
        : [other.position, m.position];
    await tx.updateQueuedMessage(m.id, { position: a });
    await tx.updateQueuedMessage(other.id, { position: b });
    return { id: m.id };
  });

/**
 * Enviar agora: com o turno rodando, a mensagem é direcionada a ele; sem turno ativo, começa um; com o turno esperando aprovação ou
 * ainda na fila, não dá para direcionar e a mensagem fica onde está, com o motivo.
 */
export const sendQueuedNow = (store: TenancyStore, ctx: TenantContext, id: string) =>
  onQueued(store, ctx, id, async (tx, m): Promise<SendOutcome> => {
    const active = await tx.activeConversationRun(m.conversationId);
    if (active !== null && active.status === "running") {
      await tx.updateQueuedMessage(m.id, { status: "steer_pending" });
      return { outcome: "steered", runId: active.id, messageId: m.id, reason: null };
    }
    if (active !== null) {
      const reason = active.status === "awaiting_approval" ? "awaiting_approval" : "not_running";
      return { outcome: "queued", runId: active.id, messageId: m.id, reason };
    }
    const conversation = await tx.getConversation(m.conversationId);
    if (conversation === null) throw new Error("conversa sumiu");
    await tx.updateQueuedMessage(m.id, { status: "removed" });
    return deliver(tx, conversation, m.body, "queue");
  });
