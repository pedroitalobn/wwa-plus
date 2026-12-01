/** Skills (specs 148 e 149, fase E5-004). */
export type SkillBadge = "verified" | "batedor" | "community" | "company";
export type SkillStatus = "ready" | "candidate" | "blocked";
export type SkillSourceKind = "link" | "file" | "batedor";

export interface SkillRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly instructions: string;
  readonly sourceKind: SkillSourceKind;
  readonly sourceUrl: string | null;
  readonly author: string | null;
  readonly license: string | null;
  readonly licenseOk: boolean;
  readonly badge: SkillBadge;
  readonly tools: readonly string[];
  readonly permissions: readonly string[];
  readonly contextTokens: number;
  /** Achados da varredura de segurança (injeção de prompt, comandos perigosos). */
  readonly findings: readonly string[];
  readonly status: SkillStatus;
  readonly batedorQuery: string | null;
  readonly createdAt: Date;
  /** Agentes em que a skill está ativa. */
  readonly agentIds: readonly string[];
}

export type NewSkill = Omit<SkillRecord, "id" | "createdAt" | "agentIds">;

/** Um item que o Batedor achou num registro do mercado. */
export interface MarketEntry {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly license: string | null;
  readonly stars: number;
  readonly source: string;
}

/** Porta para buscar skills de fora: o texto de um `SKILL.md` por link e a busca nos registros do mercado (Batedor). */
export interface SkillCatalogPort {
  fetchSkill(url: string): Promise<string>;
  searchMarket(query: string): Promise<MarketEntry[]>;
}
