/** Padrões dos agentes e memória (spec 147, fase E6-007). */
import type { AgentArea } from "../harness/types.ts";
import type { ModelTeam } from "../models/types.ts";

/** O que todo agente novo segue (área) e o que os agentes "no padrão" acompanham (orçamento por tarefa). */
export interface AgentDefaults {
  readonly area: AgentArea;
  readonly runBudgetMicros: number | null;
  /** Time de modelos dos agentes "no padrão" (spec 131). */
  readonly modelTeam: ModelTeam;
  /** Toda entrega do workspace passa por dois revisores (spec 132). */
  readonly reviewDeliveries: boolean;
  /** `null` enquanto ninguém mudou os padrões deste workspace e ambiente. */
  readonly updatedAt: Date | null;
}

export interface MemoryRecord {
  readonly id: string;
  readonly agentId: string;
  readonly content: string;
  /** Quem guardou: o próprio agente (pela execução) ou uma pessoa. */
  readonly source: "agent" | "person";
  /** "Sempre lembrar" (spec 170): entra antes das outras quando não cabem todas. */
  readonly pinned: boolean;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
