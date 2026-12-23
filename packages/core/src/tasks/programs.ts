import { Effect } from "effect";
import { deliver } from "../harness/conversations.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { isSettled } from "./project.ts";
import { type TaskPart, TaskRefused, type TaskView } from "./types.ts";

/** Tarefas da API pública (spec 107): cada uma é uma execução numa conversa. Quem chama já passou por `agents.run`. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** O mesmo teto de uma mensagem de conversa. */
export const TASK_INPUT_LIMIT = 20_000;

const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({
    try: () => store.inTenant(ctx, work),
    catch: (cause) => (cause instanceof TaskRefused ? cause : new Unavailable({ cause })),
  });
const refuse = (reason: TaskRefused["reason"]): never => {
  throw new TaskRefused({ reason });
};

async function compose(tx: TenantTx, parts: readonly TaskPart[]) {
  const texts: string[] = [];
  for (const part of parts) {
    if (part.kind === "text") texts.push(part.text.trim());
    else {
      const file =
        part.kind === "file" ? part : UUID.test(part.fileId) ? await tx.getFile(part.fileId) : refuse("file_not_found");
      if (file === null) return refuse("file_not_found");
      texts.push(`--- ${file.name} ---\n${file.content}\n--- fim de ${file.name} ---`);
    }
  }
  const text = texts.filter((t) => t !== "").join("\n\n");
  if (text === "") refuse("input_empty");
  if (text.length > TASK_INPUT_LIMIT) refuse("input_too_large");
  return text;
}

/** Cria a tarefa numa conversa nova ou na conversa da resposta anterior; devolve o id da execução. */
export const createTask = (
  store: TenancyStore,
  ctx: TenantContext,
  input: {
    agentId: string | null;
    previousRunId: string | null;
    parts: readonly TaskPart[];
    metadata: Readonly<Record<string, string>>;
  },
) =>
  Effect.gen(function* () {
    if (input.agentId === null && input.previousRunId === null)
      return yield* Effect.fail(new InvalidInput({ field: "metadata.agent_id" }));
    if (input.agentId !== null && !UUID.test(input.agentId))
      return yield* Effect.fail(new TaskRefused({ reason: "agent_not_found" }));
    if (input.previousRunId !== null && !UUID.test(input.previousRunId))
      return yield* Effect.fail(new TaskRefused({ reason: "previous_response_not_found" }));
    return yield* inTenant(store, ctx, async (tx) => {
      const body = await compose(tx, input.parts);
      const conversation = await target(tx, input, body);
      const sent = await deliver(tx, conversation, body, "queue");
      if (sent.outcome === "held") return refuse("conversation_with_person");
      if (sent.outcome !== "started" || sent.runId === null) return refuse("previous_response_in_progress");
      const stored = await tx.insertTaskRequest({
        runId: sent.runId,
        previousRunId: input.previousRunId,
        metadata: input.metadata,
      });
      if (!stored) refuse("previous_response_already_continued");
      await tx.appendAudit({
        action: "run.started",
        targetType: "run",
        targetId: sent.runId,
        data: { agentId: conversation.agentId, via: "api" },
      });
      return { runId: sent.runId };
    });
  });

async function target(tx: TenantTx, input: { agentId: string | null; previousRunId: string | null }, body: string) {
  if (input.previousRunId === null) {
    const title = body.replace(/\s+/g, " ").slice(0, 80).trim();
    const created = await tx.insertConversation({ agentId: input.agentId ?? "", title, delivery: "queue" });
    if (created === null) return refuse("agent_not_found");
    await tx.appendAudit({ action: "conversation.created", targetType: "conversation", targetId: created.id });
    return created;
  }
  const previous = await tx.getRun(input.previousRunId);
  // Execução avulsa (sem conversa) não tem histórico para continuar.
  const conversation = previous?.conversationId == null ? null : await tx.getConversation(previous.conversationId);
  if (previous === null || conversation === null) return refuse("previous_response_not_found");
  if (input.agentId !== null && input.agentId !== previous.agentId) refuse("agent_mismatch");
  if (conversation.handledBy !== null) refuse("conversation_with_person");
  if (!isSettled(previous.status) || previous.status === "awaiting_approval") refuse("previous_response_in_progress");
  if ((await tx.listConversationRuns(conversation.id)).at(-1)?.id !== previous.id)
    refuse("previous_response_already_continued");
  return conversation;
}

/** A tarefa com o diário, o pedido e os arquivos que o agente salvou nela. */
export const readTask = (store: TenancyStore, ctx: TenantContext, runId: string) =>
  Effect.gen(function* () {
    if (!UUID.test(runId)) return yield* Effect.fail(new NotFound());
    const view = yield* inTenant(store, ctx, async (tx): Promise<TaskView | null> => {
      const run = await tx.getRun(runId);
      if (run === null) return null;
      const agent = (await tx.listAgents()).find((a) => a.id === run.agentId) ?? null;
      const saved = run.events.some((e) => (e.data as { name?: string } | null)?.name === "save_file");
      return {
        run,
        agent: agent === null ? null : { id: agent.id, model: agent.model },
        request: (await tx.getTaskRequest(runId)) ?? { previousRunId: null, metadata: {} },
        files: saved
          ? (await tx.listFiles({ agentId: run.agentId, query: null })).filter((f) => f.runId === runId).reverse()
          : [],
      };
    });
    if (view === null) return yield* Effect.fail(new NotFound());
    return view;
  });

/** Cancela; repetir ou cancelar o que já terminou não muda nada. */
export const cancelTask = (store: TenancyStore, ctx: TenantContext, runId: string) =>
  Effect.gen(function* () {
    if (!UUID.test(runId)) return yield* Effect.fail(new NotFound());
    const found = yield* inTenant(store, ctx, async (tx) => {
      const run = await tx.getRun(runId);
      if (run === null) return false;
      if (run.finishedAt === null && (await tx.requestCancel(runId)))
        await tx.appendAudit({
          action: "run.cancel_requested",
          targetType: "run",
          targetId: runId,
          data: { via: "api" },
        });
      return true;
    });
    if (!found) return yield* Effect.fail(new NotFound());
  });
