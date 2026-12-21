import type { AgentArea, Autonomy } from "../harness/types.ts";
import type { ModelTeam, WorkKind } from "../models/types.ts";

/** Criação de agente a partir do objetivo (spec 138). */
export const BUILDER_LOCALES = ["pt-BR", "en", "es"] as const;
export type BuilderLocale = (typeof BUILDER_LOCALES)[number];

export const AUDIENCES = ["customers", "team", "me"] as const;
export type Audience = (typeof AUDIENCES)[number];

/** As três perguntas; sem resposta, vale a sugestão. */
export interface BuilderAnswers {
  readonly audience?: Audience | undefined;
  readonly autonomy?: Autonomy | undefined;
  readonly style?: ModelTeam | undefined;
}
export interface BuilderQuestion {
  readonly id: "audience" | "autonomy" | "style";
  readonly options: readonly string[];
  readonly suggested: string;
}

/** App que o agente pode usar por MCP. Os dados vêm do adaptador. */
export interface AppEntry {
  readonly id: string;
  readonly name: string;
  /** `null`: ainda depende de uma conta nossa ("em breve"). */
  readonly url: string | null;
  readonly works: readonly WorkKind[];
  /** Palavras do objetivo que apontam para ele, sem acento e em minúsculas. */
  readonly hints: readonly string[];
}

export interface AgentDraft {
  readonly name: string;
  readonly area: AgentArea;
  readonly work: WorkKind;
  readonly does: readonly string[];
  readonly instructions: string;
  readonly firstTasks: readonly string[];
  readonly answers: Required<{ [K in keyof BuilderAnswers]: NonNullable<BuilderAnswers[K]> }>;
  readonly questions: readonly BuilderQuestion[];
  readonly appIds: readonly string[];
  /** Quem escreveu: um modelo conectado ou as regras. */
  readonly by: "model" | "guide";
}
