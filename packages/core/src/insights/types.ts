/** Painéis, agenda e biblioteca (specs 141, 142 e 143, fase E6-005). */
import type { AgentArea, Closing, CrossReview, DoneWhen, RunStatus } from "../harness/types.ts";

/** Uma execução com o que ela consumiu (tokens dos turnos do modelo) para os painéis de uso e ROI. */
export interface UsageRow {
  readonly runId: string;
  readonly agentId: string;
  readonly status: RunStatus;
  readonly closing: Closing | null;
  readonly spentMicros: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly createdAt: Date;
}

/** Turnos de uma execução somados por modelo pedido e modelo que respondeu (spec 142). */
export interface ModelUsageRow {
  readonly runId: string;
  readonly agentId: string;
  /** `fornecedor/modelo` pedido; `null` em turnos anteriores à spec 131. */
  readonly model: string | null;
  /** O que o fornecedor disse que respondeu. */
  readonly answered: string | null;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly spentMicros: number;
}

/** Uma revisão cruzada com a execução dela (spec 132). */
export interface ReviewRow extends CrossReview {
  readonly runId: string;
  readonly agentId: string;
}

/** Linha de base do ROI de uma área: quantos minutos uma entrega poupa e quanto custa a hora de quem faria. */
export interface RoiBaseline {
  readonly area: AgentArea;
  readonly minutesPerDelivery: number;
  readonly hourlyCostMicros: number;
}

export type RoutineKind = "daily" | "weekly" | "hourly";
export interface RoutineSchedule {
  readonly kind: RoutineKind;
  /** "HH:MM" no fuso da rotina (diária e semanal). */
  readonly atTime: string | null;
  /** 0 = domingo (semanal). */
  readonly weekday: number | null;
  readonly everyHours: number | null;
  readonly timezone: string;
}
export interface RoutineRecord extends RoutineSchedule {
  readonly id: string;
  readonly agentId: string;
  readonly task: string;
  readonly nextRunAt: Date;
  readonly paused: boolean;
  readonly doneWhen: DoneWhen | null;
  /** `brain_curation`: a passada noturna do Curador, uma execução por sinal (spec 117). */
  readonly purpose: "task" | "brain_curation";
  readonly createdBy: string;
  readonly createdAt: Date;
}
/** Rotina vencida, como o trabalhador a vê (sem contexto de pessoa). */
export interface DueRoutine extends RoutineSchedule {
  readonly id: string;
  readonly nextRunAt: Date;
}

export interface FileMeta {
  readonly id: string;
  readonly agentId: string;
  readonly runId: string | null;
  readonly name: string;
  readonly mime: string;
  readonly sizeBytes: number;
  readonly createdAt: Date;
}
export interface FileRecord extends FileMeta {
  readonly content: string;
}
