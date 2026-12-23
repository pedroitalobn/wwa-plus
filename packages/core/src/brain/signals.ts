import type { RunStatus } from "../harness/types.ts";
import type { EntityKind } from "../map/types.ts";

/** Fábrica de conhecimento (spec 117, fase E3-006): quem esbarra num erro sinaliza; o Curador fecha o sinal numa execução própria. */
export const SIGNAL_PROBLEMS = ["wrong", "missing"] as const;
export type SignalProblem = (typeof SIGNAL_PROBLEMS)[number];
/** `proposed`: espera uma pessoa. `kept`: a página já estava certa. `dismissed`: a pessoa recusou. `undone`: aplicado e desfeito. */
export const SIGNAL_STATUSES = ["open", "proposed", "applied", "kept", "dismissed", "undone"] as const;
export type SignalStatus = (typeof SIGNAL_STATUSES)[number];
/** Por que a mudança espera uma pessoa (a régua de `judge`). */
export const SIGNAL_HOLDS = [
  "no_source",
  "policy",
  "person_fact",
  "older_source",
  "removal",
  "rejected_before",
  "skill",
] as const;
export type SignalHold = (typeof SIGNAL_HOLDS)[number];

/** O que muda: um fato da página ou uma passagem da skill. `before` nulo acrescenta; `after` nulo retira. */
export interface SignalChange {
  readonly before: string | null;
  readonly after: string | null;
  readonly factId: string | null;
  readonly newFactId: string | null;
  /** Página a criar, quando o assunto ainda não tem uma. */
  readonly page: { readonly kind: EntityKind; readonly name: string } | null;
  readonly quote: string | null;
  readonly sourceId: string | null;
  readonly source: string | null;
  readonly part: number | null;
}

export interface NewSignal {
  readonly problem: SignalProblem;
  /** Nome ou id da página ou da skill, ou o assunto em texto. */
  readonly subject: string;
  readonly detail: string;
  readonly evidence: string | null;
  readonly suggestion: string | null;
}
export interface KnowledgeSignal extends NewSignal {
  readonly id: string;
  readonly entityId: string | null;
  readonly skillId: string | null;
  readonly originKind: "person" | "agent";
  readonly originId: string;
  readonly runId: string | null;
  readonly times: number;
  readonly status: SignalStatus;
  readonly reason: string | null;
  readonly hold: SignalHold | null;
  readonly change: SignalChange | null;
  /** A execução do Curador mais nova para este sinal. */
  readonly curation: { readonly runId: string; readonly status: RunStatus } | null;
  readonly attempts: number;
  readonly decidedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** O sinal como a execução do Curador o recebe, com a página ou a skill de que ele fala. */
export interface SignalPart extends NewSignal {
  readonly page: {
    readonly id: string;
    readonly kind: EntityKind;
    readonly name: string;
    readonly facts: readonly {
      readonly id: string;
      readonly text: string;
      readonly sourceKind: "person" | "agent" | "document";
      readonly sources: readonly string[];
      /** Quando entrou a fonte mais nova que o sustenta. */
      readonly newest: string | null;
    }[];
    /** Textos que alguém já recusou nesta página. */
    readonly refused: readonly string[];
  } | null;
  readonly skill: { readonly id: string; readonly name: string; readonly instructions: string } | null;
  readonly sources: readonly { readonly id: string; readonly createdAt: string }[];
}
export interface SignalOutcome {
  readonly status: "applied" | "proposed" | "kept";
  readonly reason: string;
  readonly hold: SignalHold | null;
  readonly change: SignalChange | null;
}
/** `stale`: a página mudou depois da leitura. `gone`: o sinal já fechou. */
export type SignalCloseResult = { readonly status: "ok" | "stale" | "gone" };
export interface FlagResult {
  readonly id: string;
  readonly subject: string;
  /** Casou com uma página ou uma skill. */
  readonly known: boolean;
  readonly times: number;
}

/** Os sinais na transação do tenant. */
export interface SignalTx {
  /** Os 500 mais novos. */
  listSignals(): Promise<KnowledgeSignal[]>;
  getSignal(id: string): Promise<KnowledgeSignal | null>;
  flagSignal(signal: NewSignal): Promise<FlagResult>;
  /** Liga o sinal à execução que vai cuidar dele. */
  curateSignal(id: string, runId: string): Promise<void>;
  /** Aplica a proposta de um sinal; `stale` se ele não espera mais ou se a página mudou. */
  acceptSignal(id: string): Promise<"ok" | "stale">;
  /** Fecha sem mudar nada; `stale` se ele não está aberto nem proposto. */
  dismissSignal(id: string): Promise<"ok" | "stale">;
  /** Volta ao que era antes; `stale` se ele não está aplicado ou se a skill mudou. */
  undoSignal(id: string): Promise<"ok" | "stale">;
}
/** Os sinais na fila de execuções. Tudo confere o aluguel e lança `LeaseLost`. */
export interface SignalRuns {
  flagKnowledge(runId: string, token: number, signal: NewSignal): Promise<FlagResult>;
  /** `null` se o sinal já fechou ou se a execução não é de curadoria. */
  signalPart(runId: string, token: number): Promise<SignalPart | null>;
  signalClose(runId: string, token: number, outcome: SignalOutcome): Promise<SignalCloseResult>;
}
