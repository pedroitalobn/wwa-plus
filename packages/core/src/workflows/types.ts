import type { AgentArea, RunStatus } from "../harness/types.ts";
import type { RoutineSchedule } from "../insights/types.ts";

/** Quando o workflow começa (spec 139). `text` é a frase do cartão; `subject` é o nome do que chega ("pedido"). */
export type WorkflowTrigger = { readonly text: string; readonly subject: string } & (
  | { readonly kind: "manual" }
  | { readonly kind: "event" }
  | { readonly kind: "schedule"; readonly schedule: RoutineSchedule }
);
interface StepBase {
  readonly id: string;
  /** Na tarefa, o que fazer; na decisão, a pergunta de sim ou não. */
  readonly text: string;
  /** `null`: ninguém no workspace combina, e a pessoa escolhe. */
  readonly agentId: string | null;
}
export type WorkflowStep =
  | (StepBase & { readonly kind: "task" })
  | (StepBase & {
      readonly kind: "decision";
      readonly yes: readonly WorkflowStep[];
      readonly no: readonly WorkflowStep[];
    });
export interface WorkflowDefinition {
  readonly trigger: WorkflowTrigger;
  readonly steps: readonly WorkflowStep[];
}

export const MAX_STEPS = 30;
export const MAX_DEPTH = 3;
export const MAX_DATA = 20_000;

export interface StepResult {
  readonly stepId: string;
  readonly status: RunStatus;
  readonly output: string | null;
}
/** Por que uma vez parou antes do fim. */
export const STOP_REASONS = ["step_failed", "unclear_answer", "no_agent", "no_person"] as const;
export interface WorkflowStop {
  readonly reason: (typeof STOP_REASONS)[number];
  readonly stepId: string;
}

export interface WorkflowRecord {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly definition: WorkflowDefinition;
  readonly activeVersion: number | null;
  readonly simulatedVersion: number | null;
  readonly nextRunAt: Date | null;
  /** O endereço secreto existe; o segredo em si só é mostrado ao criar. */
  readonly hasAddress: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
export interface WorkflowVersionRecord {
  readonly version: number;
  readonly name: string;
  readonly definition: WorkflowDefinition;
  readonly createdBy: string;
  readonly createdAt: Date;
}
export interface WorkflowRunRecord {
  readonly id: string;
  readonly workflowId: string;
  readonly version: number;
  readonly definition: WorkflowDefinition;
  readonly data: string;
  readonly startedBy: "manual" | "schedule" | "event";
  readonly status: "running" | "completed" | "stopped" | "canceled";
  readonly output: string | null;
  readonly stop: WorkflowStop | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
  readonly steps: readonly (StepResult & { readonly runId: string; readonly agentId: string })[];
}

/** O que a porta do tenant oferece (`TenantTx`). */
export interface WorkflowTx {
  listWorkflows(): Promise<WorkflowRecord[]>;
  insertWorkflow(input: { name: string; definition: WorkflowDefinition }): Promise<WorkflowRecord>;
  /** `"conflict"` se a versão atual não é a esperada; `null` se não existe aqui. */
  saveWorkflowVersion(input: {
    id: string;
    expected: number;
    name: string;
    definition: WorkflowDefinition;
  }): Promise<WorkflowRecord | "conflict" | null>;
  listWorkflowVersions(id: string): Promise<WorkflowVersionRecord[]>;
  /** Ativar grava a pessoa do contexto como quem ativou. */
  updateWorkflow(
    id: string,
    patch: {
      activeVersion?: number | null;
      nextRunAt?: Date | null;
      simulatedVersion?: number;
      eventHash?: string;
      deleted?: true;
    },
  ): Promise<void>;
  insertWorkflowRun(input: {
    workflowId: string;
    version: number;
    definition: WorkflowDefinition;
    data: string;
  }): Promise<string>;
  /** Mais recentes primeiro. */
  listWorkflowRuns(workflowId: string | null, limit: number): Promise<WorkflowRunRecord[]>;
  /** Cancela a vez e pede o cancelamento do passo aberto; `false` se ela já terminou ou não existe aqui. */
  cancelWorkflowRun(id: string): Promise<boolean>;
}

/** O que o trabalhador e o endereço secreto usam, fora do contexto de uma pessoa. */
export interface WorkflowQueue {
  dueWorkflows(limit: number): Promise<{ id: string; schedule: RoutineSchedule; nextRunAt: Date }[]>;
  fireWorkflow(id: string, expected: Date, next: Date): Promise<string | null>;
  workflowEvent(input: {
    hash: string;
    key: string | null;
    data: string;
  }): Promise<"started" | "repeated" | "busy" | "not_found">;
  readyWorkflows(
    limit: number,
  ): Promise<{ id: string; definition: WorkflowDefinition; data: string; results: StepResult[] }[]>;
  advanceWorkflow(input: {
    id: string;
    done: number;
    stepId: string;
    agentId: string;
    input: string;
  }): Promise<"ok" | "stale" | "no_agent" | "no_person">;
  finishWorkflow(input: {
    id: string;
    done: number;
    output: string | null;
    stop: WorkflowStop | null;
  }): Promise<boolean>;
}

export interface WorkflowDraft {
  readonly name: string;
  readonly definition: WorkflowDefinition;
  readonly by: "model" | "guide";
}
/** Quem pode receber passos. */
export interface StepAgent {
  readonly id: string;
  readonly name: string;
  readonly area: AgentArea;
}
