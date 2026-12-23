import type { Area } from "@wwa/agents-render";

/** O time base do v0 (doc 26): o Chefe, as sete áreas do dia a dia e os três agentes que servem a empresa toda. */
export const BASE_AREAS = [
  "chefe",
  "atendimento",
  "comercial",
  "vendas",
  "marketing",
  "financas",
  "administrativo",
  "rh",
] as const satisfies readonly Area[];
export const SHARED_AREAS = ["assistente", "tarefas", "comunicacoes"] as const satisfies readonly Area[];
export const BASE_TEAM: readonly Area[] = [...BASE_AREAS, ...SHARED_AREAS];
