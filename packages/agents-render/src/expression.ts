import type { Expression } from "./glyphs.ts";

/**
 * Estado real → expressão (doc 30 §2). O estado do agente vem das execuções dele: a que pede a pessoa (aprovação) vale mais que a que
 * trabalha, que vale mais que a que acabou de chegar; sem nada em andamento, vale a mais recente.
 */
export type RunStatusLike =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "canceled"
  | "escalated";
export type ClosingLike = "delivered" | "needs_review" | "blocked";

export interface RunLike {
  readonly id: string;
  readonly status: RunStatusLike;
  readonly closing: ClosingLike | null;
  readonly createdAt: string;
}

export const AGENT_STATES = [
  "em_pausa",
  "ouvindo",
  "trabalhando",
  "aguardando_voce",
  "combinado",
  "entregou",
  "precisa_conferir",
  "precisa_de_voce",
  "bloqueado",
] as const;
export type AgentState = (typeof AGENT_STATES)[number];

export const EXPRESSION_OF_STATE: Readonly<Record<AgentState, Expression>> = {
  em_pausa: "em_pausa",
  ouvindo: "ouvindo",
  trabalhando: "trabalhando",
  aguardando_voce: "atento",
  combinado: "combinado",
  entregou: "feliz",
  precisa_conferir: "focado",
  precisa_de_voce: "surpreso",
  bloqueado: "surpreso",
};

/** Estado de uma execução; `previous` é o status visto antes (aprovação concedida = Combinado). */
export function runState(run: RunLike, previous?: RunStatusLike | null): AgentState {
  switch (run.status) {
    case "queued":
      return previous === "awaiting_approval" ? "combinado" : "ouvindo";
    case "running":
      return previous === "awaiting_approval" ? "combinado" : "trabalhando";
    case "awaiting_approval":
      return "aguardando_voce";
    case "completed":
      if (run.closing === "needs_review") return "precisa_conferir";
      if (run.closing === "blocked") return "bloqueado";
      return "entregou";
    case "escalated":
      return "precisa_de_voce";
    case "failed":
      return "bloqueado";
    case "canceled":
      return "em_pausa";
  }
}

const PRIORITY: Readonly<Record<RunStatusLike, number>> = {
  awaiting_approval: 3,
  escalated: 3,
  running: 2,
  queued: 1,
  completed: 0,
  failed: 0,
  canceled: 0,
};

/** A execução que define o estado do agente (ou `null` se ele nunca trabalhou). */
export function leadingRun<R extends RunLike>(runs: readonly R[]): R | null {
  let best: R | null = null;
  for (const run of runs) {
    if (best === null) {
      best = run;
      continue;
    }
    const a = PRIORITY[run.status];
    const b = PRIORITY[best.status];
    if (a > b || (a === b && run.createdAt > best.createdAt)) best = run;
  }
  return best;
}

export function agentState(runs: readonly RunLike[], previous?: (runId: string) => RunStatusLike | null) {
  const run = leadingRun(runs);
  const state: AgentState = run === null ? "em_pausa" : runState(run, previous?.(run.id) ?? null);
  return { run, state, expression: EXPRESSION_OF_STATE[state] };
}
