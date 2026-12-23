import type { CrossReview, JournalEvent, RunDetail, RunStatus } from "../harness/types.ts";
import type { FileMeta } from "../insights/types.ts";
import type { TaskEvent, TaskFile, TaskItem, TaskResponse, TaskStatus, TaskView } from "./types.ts";

/**
 * Projeção pura do diário da execução no formato da Responses API (spec 107). O mesmo diário gera sempre os mesmos eventos com os mesmos
 * números, então acompanhar de novo é gerar outra vez e pular o que já foi visto.
 */
const STATUS: Record<RunStatus, TaskStatus> = {
  queued: "queued",
  running: "in_progress",
  // Uma pessoa precisa decidir ou assumir: a resposta não termina sozinha.
  awaiting_approval: "incomplete",
  escalated: "incomplete",
  completed: "completed",
  failed: "failed",
  canceled: "cancelled",
};
export const taskStatus = (status: RunStatus): TaskStatus => STATUS[status];
/** A resposta não muda mais sem alguém agir. */
export const isSettled = (status: RunStatus) => status !== "queued" && status !== "running";

export const responseId = (runId: string) => `resp_${runId}`;
export const fileId = (id: string) => `file_${id}`;
const seconds = (at: Date) => Math.floor(at.getTime() / 1000);

export const toTaskFile = (f: FileMeta): TaskFile => ({
  id: fileId(f.id),
  object: "file",
  filename: f.name,
  bytes: f.sizeBytes,
  mime_type: f.mime,
  created_at: seconds(f.createdAt),
});

/** Motivo curto e estável; o texto da falha fica na mensagem. */
const failureCode = (error: string | null) =>
  error?.startsWith("modelo indisponível")
    ? "model_unavailable"
    : error?.startsWith("limite de")
      ? "max_steps"
      : "task_failed";
const FAILURE_MESSAGE: Record<string, string> = {
  model_unavailable: "No connected provider serves the agent's model.",
  max_steps: "The agent reached its step limit.",
  task_failed: "The agent could not finish the task.",
};

interface JournalLine {
  readonly kind: JournalEvent["kind"] | "approval_requested";
  readonly seq: number;
  readonly data: unknown;
}

function walk(view: TaskView, emit: (type: string, data: Record<string, unknown>) => void) {
  const items: TaskItem[] = [];
  const calls = new Map<string, number>();
  const usage = { input: 0, output: 0, turns: 0 };
  let model: string | null = null;
  const add = (item: TaskItem) => {
    items.push(item);
    return items.length - 1;
  };
  const message = (seq: number, text: string) => {
    const id = `msg_${view.run.id}_${seq}`;
    const part = { type: "output_text", text, annotations: [] as [] } as const;
    const item = { type: "message", id, role: "assistant", status: "completed", content: [part] } as const;
    const output_index = add(item);
    const at = { item_id: id, output_index, content_index: 0 };
    emit("response.output_item.added", { output_index, item: { ...item, status: "in_progress", content: [] } });
    emit("response.content_part.added", { ...at, part: { ...part, text: "" } });
    emit("response.output_text.delta", { ...at, delta: text, logprobs: [] });
    emit("response.output_text.done", { ...at, text, logprobs: [] });
    emit("response.content_part.done", { ...at, part });
    emit("response.output_item.done", { output_index, item });
  };
  for (const line of view.run.events as readonly JournalLine[]) {
    if (line.kind === "model_turn") {
      const data = line.data as Extract<JournalEvent, { kind: "model_turn" }>["data"];
      usage.turns += 1;
      usage.input += data.usage?.inputTokens ?? 0;
      usage.output += data.usage?.outputTokens ?? 0;
      model = data.requested ?? model;
      // O texto que uma regra da empresa barrou não sai (spec 073).
      if (data.turn.text.trim() !== "" && data.conduct === undefined) message(line.seq, data.turn.text);
      if (data.turn.type !== "tools") continue;
      for (const call of data.turn.calls) {
        const item = {
          type: "mcp_call",
          id: `mcp_${view.run.id}_${call.id}`,
          server_label: "wwa",
          name: call.name,
          arguments: JSON.stringify(call.arguments),
          status: "in_progress",
          output: null,
          error: null,
        } as const;
        const output_index = add(item);
        calls.set(call.id, output_index);
        emit("response.output_item.added", { output_index, item });
        emit("response.mcp_call.in_progress", { output_index, item_id: item.id });
      }
    } else if (line.kind === "review") {
      // A revisão cruzada (spec 132) é consumo da tarefa, sem item na resposta.
      for (const o of (line.data as CrossReview).opinions) {
        usage.input += o.usage.inputTokens;
        usage.output += o.usage.outputTokens;
      }
    } else if (line.kind === "tool_result") {
      const data = line.data as Extract<JournalEvent, { kind: "tool_result" }>["data"];
      const output_index = calls.get(data.callId);
      const open = output_index === undefined ? undefined : items[output_index];
      if (output_index === undefined || open?.type !== "mcp_call") continue;
      const refused = data.refused === true;
      const item: TaskItem = {
        ...open,
        status: refused ? "failed" : "completed",
        output: refused ? null : data.output,
        error: refused ? data.output : null,
      };
      items[output_index] = item;
      emit(refused ? "response.mcp_call.failed" : "response.mcp_call.completed", { output_index, item_id: item.id });
      emit("response.output_item.done", { output_index, item });
    } else if (line.kind === "approval_requested") {
      const data = line.data as { approvalId: string; tool: string; arguments: unknown };
      const item = {
        type: "mcp_approval_request",
        id: `mcpr_${data.approvalId}`,
        server_label: "wwa",
        name: data.tool,
        arguments: JSON.stringify(data.arguments),
      } as const;
      const output_index = add(item);
      emit("response.output_item.added", { output_index, item });
      emit("response.output_item.done", { output_index, item });
    } else if (line.kind === "approval") {
      // Ocupa o número do `response.incomplete` que encerrou o acompanhamento enquanto a pessoa decidia.
      emit("response.in_progress", { response: snapshot(view) });
    }
  }
  return { items, usage, model };
}

const base = (view: TaskView) => ({
  id: responseId(view.run.id),
  object: "response" as const,
  created_at: seconds(view.run.createdAt),
  background: false,
  instructions: null,
  parallel_tool_calls: false as const,
  previous_response_id: view.request.previousRunId === null ? null : responseId(view.request.previousRunId),
  metadata: { ...view.request.metadata, agent_id: view.run.agentId },
  tool_choice: "auto" as const,
  tools: [] as [],
});
const link = (run: RunDetail) => ({
  run_id: run.id,
  agent_id: run.agentId,
  conversation_id: run.conversationId,
  closing: null,
  estimated_cost_usd: 0,
});

/** O começo da resposta, igual em toda leitura: não depende de até onde a execução chegou. */
const snapshot = (view: TaskView): TaskResponse => ({
  ...base(view),
  completed_at: null,
  status: "in_progress",
  error: null,
  incomplete_details: null,
  model: view.agent?.model ?? "",
  output: [],
  usage: null,
  files: [],
  wwa: link(view.run),
});

export function taskResponse(view: TaskView): TaskResponse {
  const { items, usage, model } = walk(view, () => {});
  const { run } = view;
  const settled = isSettled(run.status);
  const code = run.status === "failed" ? failureCode(run.error) : null;
  return {
    ...base(view),
    completed_at: run.finishedAt === null ? null : seconds(run.finishedAt),
    status: taskStatus(run.status),
    error: code === null ? null : { code, message: FAILURE_MESSAGE[code] ?? "" },
    incomplete_details:
      run.status === "awaiting_approval"
        ? { reason: "approval_required" }
        : run.status === "escalated"
          ? { reason: run.escalation?.reason === "budget" ? "budget_reached" : "needs_person" }
          : null,
    model: model ?? view.agent?.model ?? "",
    output: items.map((i) =>
      settled && run.status !== "awaiting_approval" && i.type === "mcp_call" && i.status === "in_progress"
        ? { ...i, status: "incomplete" as const }
        : i,
    ),
    usage:
      usage.turns === 0
        ? null
        : {
            input_tokens: usage.input,
            input_tokens_details: { cached_tokens: 0 },
            output_tokens: usage.output,
            output_tokens_details: { reasoning_tokens: 0 },
            total_tokens: usage.input + usage.output,
          },
    files: view.files.map(toTaskFile),
    wwa: { ...link(run), closing: run.closing, estimated_cost_usd: run.spentMicros / 1_000_000 },
  };
}

/** Todos os eventos até agora. Só cresce no fim, com a exceção documentada do `response.incomplete` durante uma aprovação. */
export function taskEvents(view: TaskView): TaskEvent[] {
  const events: TaskEvent[] = [];
  const emit = (type: string, data: Record<string, unknown>) =>
    events.push({ type, sequence_number: events.length, ...data });
  emit("response.created", { response: snapshot(view) });
  emit("response.in_progress", { response: snapshot(view) });
  walk(view, emit);
  if (isSettled(view.run.status)) {
    const response = taskResponse(view);
    // O formato não tem evento de cancelamento: a resposta diz `cancelled` dentro de `response.incomplete`.
    const type = response.status === "completed" || response.status === "failed" ? response.status : "incomplete";
    emit(`response.${type}`, { response });
  }
  return events;
}
