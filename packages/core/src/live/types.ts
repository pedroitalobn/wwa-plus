/** Time ao vivo (spec 125, fase E6-003): a projeção dos eventos reais em nós e arestas. */
import type { AgentArea, Closing, RunStatus } from "../harness/types.ts";

export type LiveRef = { readonly kind: "agent" | "person"; readonly id: string };

export interface LiveAgent {
  readonly agentId: string;
  readonly memberId: string | null;
  readonly name: string;
  readonly area: AgentArea;
  /** Status e fechamento da execução que define o estado (a aprovação pedida vale mais que o trabalho). */
  readonly status: RunStatus | null;
  readonly closing: Closing | null;
  /** Pedido da tarefa em andamento; `null` no modo TV, que nunca mostra conteúdo. */
  readonly task: string | null;
  /** Desde quando o agente está nesse estado. */
  readonly since: Date | null;
  readonly active: number;
  readonly waiting: number;
}

export interface LivePerson {
  readonly userId: string;
  /** Nome no diretório; no modo TV, só as iniciais. */
  readonly name: string;
}

export type LiveEdgeKind = "request" | "delegation" | "delivery" | "approval";

export interface LiveEdge {
  readonly kind: LiveEdgeKind;
  readonly from: LiveRef;
  readonly to: LiveRef;
  /** Eventos na janela (a espessura da linha). */
  readonly count: number;
  /** O que espera nesta linha agora (aprovações esperando a pessoa, tarefas esperando o outro agente). */
  readonly queue: number;
  readonly oldestWaitingAt: Date | null;
  /** O último evento real: o losango viaja quando ele muda. */
  readonly lastAt: Date;
  readonly bottleneck: boolean;
}

export interface LiveTeam {
  readonly at: Date;
  readonly windowMinutes: number;
  readonly redacted: boolean;
  readonly agents: readonly LiveAgent[];
  readonly people: readonly LivePerson[];
  readonly edges: readonly LiveEdge[];
  readonly indicators: {
    readonly tasksLastHour: number;
    readonly active: number;
    readonly waitingApprovals: number;
    readonly blocked: number;
  };
}
