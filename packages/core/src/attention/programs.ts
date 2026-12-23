import { Effect } from "effect";
import { requestStatus } from "../clients/programs.ts";
import { NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import type { AttentionItem } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Depois disso, o que travou ou ficou por conferir continua no histórico, mas sai da fila. Decisão pendente não vence. */
export const ATTENTION_DAYS = 14;
const LIMIT = 100;
/** A ordem da fila (doc 35). */
const ORDER = ["approval", "request", "failure", "message", "check", "knowledge", "map"] as const;

const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

/** O que espera a pessoa neste workspace e ambiente. `decides`: ela tem `agents.manage` e recebe também os pedidos de decisão. */
export const attention = (store: TenancyStore, ctx: TenantContext, decides: boolean, now: Date = new Date()) =>
  inTenant(store, ctx, async (tx): Promise<AttentionItem[]> => {
    const since = new Date(now.getTime() - ATTENTION_DAYS * 86_400_000);
    const runs = await tx.listAttentionRuns(since, LIMIT);
    const inbox = await tx.listInbox();
    const items: AttentionItem[] = [];
    // Quem assumiu a conversa já está tratando o que travou nela.
    const taken = new Set(inbox.flatMap((i) => (i.conversation.handledBy === null ? [] : [i.conversation.id])));
    const base = ({ run, agentName }: (typeof runs)[number]) => ({
      runId: run.id,
      agentId: run.agentId,
      agentName,
      conversationId: run.conversationId,
      task: run.input,
    });
    for (const r of runs) {
      const { run } = r;
      const at = run.finishedAt ?? run.createdAt;
      if (run.conversationId !== null && taken.has(run.conversationId)) continue;
      if (run.status === "escalated" || run.status === "failed")
        items.push({ ...base(r), id: `run:${run.id}`, kind: "failure", at, reason: run.escalation?.reason ?? "error" });
      else if (run.status === "completed")
        items.push({ ...base(r), id: `run:${run.id}`, kind: "check", at, review: run.review?.outcome ?? null });
    }
    for (const { conversation, waiting, lastActivityAt } of inbox)
      if (conversation.handledBy === ctx.userId && waiting > 0)
        items.push({
          id: `conversation:${conversation.id}`,
          kind: "message",
          at: lastActivityAt,
          conversationId: conversation.id,
          title: conversation.title,
          waiting,
        });
    if (decides) {
      const byRun = new Map(runs.map((r) => [r.run.id, r]));
      for (const approval of await tx.listApprovals()) {
        const r = byRun.get(approval.runId);
        if (r !== undefined)
          items.push({
            ...base(r),
            id: `approval:${approval.id}`,
            kind: "approval",
            at: approval.requestedAt,
            approval,
          });
      }
      for (const r of await tx.listClientRequests(LIMIT))
        if (requestStatus(r, now) === "pending")
          items.push({ id: `request:${r.id}`, kind: "request", at: r.createdAt, requestId: r.id });
      const signals = (await tx.listSignals()).filter((s) => s.status === "proposed");
      const oldest = signals.reduce<Date | null>((d, s) => (d === null || s.createdAt < d ? s.createdAt : d), null);
      if (oldest !== null) items.push({ id: "knowledge", kind: "knowledge", at: oldest, count: signals.length });
      const map = await tx.mapProposals();
      if (map.oldest !== null) items.push({ id: "map", kind: "map", at: map.oldest, count: map.count });
    }
    return items.sort(
      (a, b) =>
        ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id),
    );
  });

/** "Já vi": tira da fila desta pessoa uma tarefa travada ou a conferir. Pedido de decisão só sai quando alguém decide. */
export const markSeen = (store: TenancyStore, ctx: TenantContext, runId: string) =>
  Effect.gen(function* () {
    if (!UUID.test(runId)) return yield* Effect.fail(new NotFound());
    const found = yield* inTenant(store, ctx, (tx) => tx.markAttentionSeen(runId));
    if (!found) return yield* Effect.fail(new NotFound());
  });
