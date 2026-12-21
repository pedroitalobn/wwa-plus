import { Data } from "effect";
import type { AgentRecord, RunDetail } from "../harness/types.ts";
import type { FileMeta } from "../insights/types.ts";

/** O que só a API de tarefas sabe da execução (spec 107). */
export interface TaskRequest {
  readonly previousRunId: string | null;
  readonly metadata: Readonly<Record<string, string>>;
}

/** Por que a tarefa não pôde ser criada. */
export type TaskRefusal =
  | "agent_not_found"
  | "agent_mismatch"
  | "previous_response_not_found"
  | "previous_response_in_progress"
  | "previous_response_already_continued"
  | "conversation_with_person"
  | "file_not_found"
  | "input_empty"
  | "input_too_large";
export class TaskRefused extends Data.TaggedError("TaskRefused")<{ readonly reason: TaskRefusal }> {}

/** Pedaço da mensagem: texto, arquivo de texto enviado ou arquivo da biblioteca. */
export type TaskPart =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "file"; readonly name: string; readonly content: string }
  | { readonly kind: "library"; readonly fileId: string };

/** Tudo que a resposta mostra de uma tarefa. */
export interface TaskView {
  readonly run: RunDetail;
  readonly agent: Pick<AgentRecord, "id" | "model"> | null;
  readonly request: TaskRequest;
  /** Arquivos que o agente salvou nesta tarefa. */
  readonly files: readonly FileMeta[];
}

export type TaskStatus = "queued" | "in_progress" | "completed" | "failed" | "cancelled" | "incomplete";

export type TaskItem =
  | {
      readonly type: "message";
      readonly id: string;
      readonly role: "assistant";
      readonly status: "completed";
      readonly content: readonly { readonly type: "output_text"; readonly text: string; readonly annotations: [] }[];
    }
  | {
      readonly type: "mcp_call";
      readonly id: string;
      readonly server_label: "wwa";
      readonly name: string;
      readonly arguments: string;
      readonly status: "in_progress" | "completed" | "failed" | "incomplete";
      readonly output: string | null;
      readonly error: string | null;
    }
  | {
      readonly type: "mcp_approval_request";
      readonly id: string;
      readonly server_label: "wwa";
      readonly name: string;
      readonly arguments: string;
    };

export interface TaskFile {
  readonly id: string;
  readonly object: "file";
  readonly filename: string;
  readonly bytes: number;
  readonly mime_type: string;
  readonly created_at: number;
}

/** Resposta no formato da Responses API; `files` e `wwa` são nossos. */
export interface TaskResponse {
  readonly id: string;
  readonly object: "response";
  readonly created_at: number;
  readonly completed_at: number | null;
  readonly status: TaskStatus;
  readonly background: boolean;
  readonly error: { readonly code: string; readonly message: string } | null;
  readonly incomplete_details: { readonly reason: string } | null;
  readonly instructions: null;
  readonly model: string;
  readonly output: readonly TaskItem[];
  readonly parallel_tool_calls: false;
  readonly previous_response_id: string | null;
  readonly metadata: Readonly<Record<string, string>>;
  readonly tool_choice: "auto";
  readonly tools: [];
  readonly usage: {
    readonly input_tokens: number;
    readonly input_tokens_details: { readonly cached_tokens: number };
    readonly output_tokens: number;
    readonly output_tokens_details: { readonly reasoning_tokens: number };
    readonly total_tokens: number;
  } | null;
  readonly files: readonly TaskFile[];
  readonly wwa: {
    readonly run_id: string;
    readonly agent_id: string;
    readonly conversation_id: string | null;
    readonly closing: string | null;
    readonly estimated_cost_usd: number;
  };
}

export type TaskEvent = { readonly type: string; readonly sequence_number: number } & Readonly<Record<string, unknown>>;
