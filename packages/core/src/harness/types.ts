/** WWA+ Harness: kernel, porta de modelo e execuções duráveis (specs 010 e 041, fase E3-001). */
import type { EnvironmentName } from "../tenancy/types.ts";

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

/** O que o modelo decidiu num turno: responder (fim) ou pedir ferramentas. */
export type ModelTurn =
  | { readonly type: "final"; readonly text: string }
  | { readonly type: "tools"; readonly text: string; readonly calls: readonly ToolCall[] };

export type ModelMessage =
  | { readonly role: "system" | "user"; readonly content: string }
  | { readonly role: "assistant"; readonly content: string; readonly calls?: readonly ToolCall[] }
  | { readonly role: "tool"; readonly callId: string; readonly name: string; readonly content: string };

export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
}

/** Porta do modelo (spec 006 traz os provedores reais; aqui o contrato e o simulado). */
export interface ModelProvider {
  /** Prefixo do id do modelo que este provedor atende (`simulated`, `openai`, `anthropic`…). */
  readonly id: string;
  complete(input: {
    model: string;
    messages: readonly ModelMessage[];
    tools: readonly ToolSpec[];
  }): Promise<{ turn: ModelTurn; usage?: { inputTokens: number; outputTokens: number } }>;
}

/** Ferramenta do harness. `run` pode demorar; o resultado volta como texto para o modelo. */
export interface HarnessTool {
  readonly spec: ToolSpec;
  run(args: Readonly<Record<string, unknown>>, signal: AbortSignal): Promise<string>;
}

/** Uso de um turno do modelo; `costMicros` é o custo estimado em micro-dólares pela tabela de preços (spec 043). */
export interface TurnUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costMicros: number;
}

/** Por que a execução parou e precisa da pessoa (spec 043): teto de gasto ou o mesmo resultado duas vezes. */
export type Escalation =
  | { readonly reason: "budget"; readonly spentMicros: number; readonly budgetMicros: number }
  | {
      readonly reason: "repeated_result";
      readonly tool: string;
      readonly arguments: Readonly<Record<string, unknown>>;
      readonly result: string;
      readonly attempts: number;
    };

/** Evento do diário. A ordem (`seq`) é a do banco; o kernel só lê `kind` e `data`. */
export type JournalEvent =
  | {
      readonly seq: number;
      readonly kind: "model_turn";
      readonly data: { readonly turn: ModelTurn; readonly usage?: TurnUsage };
    }
  | {
      readonly seq: number;
      readonly kind: "tool_result";
      readonly data: { readonly callId: string; readonly name: string; readonly output: string };
    }
  | {
      readonly seq: number;
      readonly kind: "resumed";
      readonly data: { readonly worker: string; readonly claim: number };
    };

export interface ClaimedRun {
  readonly runId: string;
  readonly token: number;
  readonly model: string;
  readonly instructions: string;
  readonly input: string;
  readonly maxSteps: number;
  /** Teto de gasto da execução em micro-dólares (null = sem teto além dos passos máximos). */
  readonly budgetMicros: number | null;
}

/** Fila de execuções vista pelo trabalhador (no Postgres, funções do papel wwa_owner com aluguel e fencing). */
export interface RunQueue {
  claim(worker: string, leaseSeconds: number): Promise<ClaimedRun | null>;
  journal(runId: string, token: number): Promise<JournalEvent[]>;
  /** Grava um passo; lança `LeaseLost` se o aluguel foi perdido. */
  append(runId: string, token: number, kind: JournalEvent["kind"], data: unknown): Promise<number>;
  heartbeat(runId: string, token: number, leaseSeconds: number): Promise<"ok" | "lost" | "canceled">;
  finish(
    runId: string,
    token: number,
    outcome: {
      status: "completed" | "failed" | "canceled" | "escalated";
      output: string | null;
      error: string | null;
      escalation?: Escalation;
    },
  ): Promise<void>;
}

export class LeaseLost extends Error {
  constructor() {
    super("aluguel da execução perdido");
  }
}

export interface AgentRecord {
  readonly id: string;
  readonly name: string;
  readonly instructions: string;
  readonly model: string;
  readonly createdAt: Date;
}

export type RunStatus = "queued" | "running" | "completed" | "failed" | "canceled" | "escalated";

export interface RunRecord {
  readonly id: string;
  readonly agentId: string;
  readonly input: string;
  readonly status: RunStatus;
  readonly output: string | null;
  readonly error: string | null;
  readonly claims: number;
  readonly budgetMicros: number | null;
  readonly spentMicros: number;
  readonly escalation: Escalation | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
}

export interface RunDetail extends RunRecord {
  readonly events: readonly {
    readonly seq: number;
    readonly kind: string;
    readonly data: unknown;
    readonly at: Date;
  }[];
}

/** Modelos oferecidos nesta fase (os provedores reais entram com a spec 006). */
export const MODEL_CATALOG = ["simulated/scripted"] as const;

export type { EnvironmentName };
