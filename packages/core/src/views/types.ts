/** Visões de convivência (spec 134, fase E5-007). */
import type { RunRecord, RunStatus } from "../harness/types.ts";

/** Uma tarefa que a pessoa começou (primeira pessoa da cadeia de quem pediu). */
export interface DoneForMeItem {
  readonly run: RunRecord;
  readonly agentName: string;
  readonly hasReceipt: boolean;
}

/** Números de um agente para quem responde por ele. */
export interface AgentStats {
  readonly agentId: string;
  readonly memberId: string | null;
  readonly name: string;
  readonly responsibleUserId: string | null;
  readonly total: number;
  readonly delivered: number;
  readonly failed: number;
  readonly escalated: number;
  readonly active: number;
  readonly waiting: number;
  readonly spentMicros: number;
  readonly lastStatus: RunStatus | null;
  readonly lastRunAt: Date | null;
}

/** O que cada membro do diretório está fazendo agora (página do time). */
export interface MemberActivity {
  readonly memberId: string;
  readonly kind: "person" | "agent";
  readonly agentId: string | null;
  /** Pedido da tarefa em andamento (do agente, ou a mais recente que a pessoa começou). */
  readonly current: string | null;
  readonly inProgress: number;
  readonly waiting: number;
  readonly deliveredToday: number;
}
