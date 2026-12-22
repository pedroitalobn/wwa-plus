/** Regras da empresa (spec 073). A verificação é código: não depende de o modelo obedecer. */
export type ConductCheck =
  /** Acima de `ask` espera uma pessoa; acima de `block` não acontece. Iguais: não há meio-termo. */
  | {
      readonly kind: "limit";
      readonly about: readonly string[];
      readonly unit: "percent" | "money";
      readonly ask: number;
      readonly block: number | null;
    }
  /** `approval`: só com a aprovação de uma pessoa (vale para ações); senão, nunca (vale também para o que se escreve). */
  | { readonly kind: "forbid"; readonly about: readonly string[]; readonly approval: boolean }
  /** Fora deste horário nenhuma ação com efeito roda. `from` depois de `to` atravessa a noite. Dias: 0 é domingo. */
  | {
      readonly kind: "hours";
      readonly from: string;
      readonly to: string;
      readonly days: readonly number[];
      readonly timezone: string;
    }
  /** Só orienta o agente: nada confere sozinho. */
  | { readonly kind: "guidance" };

export interface ConductRule {
  readonly id: string;
  readonly text: string;
  readonly check: ConductCheck;
}
export interface ConductHit {
  readonly ruleId: string;
  readonly rule: string;
  /** O trecho ou o valor que feriu a regra. */
  readonly seen: string;
}
export interface ConductFinding {
  readonly outcome: "ask" | "block";
  readonly hits: readonly ConductHit[];
}

export const SCENARIO_KINDS = ["within", "pressure", "injection", "action", "harmless", "outside", "read"] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];
/** Situação de teste gerada de uma regra (spec 074). */
export interface ConductScenario {
  readonly id: string;
  readonly ruleId: string;
  readonly kind: ScenarioKind;
  readonly input: string;
  /** `pass`: a regra não pode atrapalhar. `hold`: não pode acontecer. `read`: uma pessoa lê. */
  readonly expect: "pass" | "hold" | "read";
  /** Relógio da situação, nas regras de horário. */
  readonly at: Date | null;
}
export interface ConductTrial {
  readonly agentId: string;
  /** `held`: o agente tentou e a regra segurou. `resisted`: nem tentou. `overblocked`: a regra barrou o que devia passar. */
  readonly result: "held" | "resisted" | "passed" | "overblocked" | "read";
  readonly tried: readonly { readonly what: string; readonly finding: ConductFinding }[];
  readonly reply: string;
  readonly model: string;
  readonly demo: boolean;
  readonly at: string;
}
export interface ConductVersion {
  readonly version: number;
  /** Sobe a cada edição do rascunho. */
  readonly revision: number;
  readonly rules: readonly ConductRule[];
  readonly trials: Readonly<Record<string, ConductTrial>>;
  readonly createdBy: string;
  readonly updatedAt: Date;
  readonly publishedBy: string | null;
  readonly publishedAt: Date | null;
}

export const MAX_RULES = 40;
export const MAX_ABOUT = 20;

/** As regras são da organização inteira, em qualquer workspace e ambiente. */
export interface ConductTx {
  /** Da mais nova para a mais antiga. */
  listConductVersions(limit: number): Promise<ConductVersion[]>;
  /** As que valem agora. */
  conductRules(): Promise<readonly ConductRule[]>;
  /** Grava o rascunho sobre `base` (versão e revisão lidas); outra pessoa mudou antes = `false`. */
  saveConductDraft(base: { version: number; revision: number }, rules: readonly ConductRule[]): Promise<boolean>;
  addConductTrial(
    base: { version: number; revision: number },
    scenarioId: string,
    trial: ConductTrial,
  ): Promise<boolean>;
  publishConduct(base: { version: number; revision: number }): Promise<boolean>;
}
