import type { RunStatus } from "../harness/types.ts";
import type { EntityKind } from "../map/types.ts";

/** Cérebro da empresa (specs 097 e 101, fase E3-005): fontes, trechos, leituras e recibos. As páginas são as entidades do Mapa Vivo. */
export const SOURCE_KINDS = ["file", "text", "web"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/** Pedaço de uma fonte, na ordem em que aparece. Várias `position` formam uma `part`, que é o que o Curador lê de uma vez. */
export interface Passage {
  readonly part: number;
  readonly position: number;
  readonly heading: string | null;
  readonly content: string;
}

export interface BrainSource {
  readonly id: string;
  readonly kind: SourceKind;
  readonly name: string;
  readonly url: string | null;
  readonly characters: number;
  readonly parts: number;
  readonly createdBy: string;
  readonly createdAt: Date;
  /** A leitura mais nova de cada parte. */
  readonly readings: readonly BrainReading[];
}
export interface BrainReading {
  readonly part: number;
  readonly runId: string;
  readonly status: RunStatus;
}

/** Recibo de um fato ou de uma ligação: a frase exata, na parte de uma fonte. */
export interface BrainReceipt {
  readonly factId: string | null;
  readonly linkId: string | null;
  readonly sourceId: string;
  readonly source: string;
  readonly part: number;
  readonly quote: string;
}

export interface SourceRef {
  readonly id: string;
  readonly name: string;
  readonly part: number;
}
/** O que o armazenamento devolve para uma busca: páginas e trechos com alguma das palavras. Quem escolhe é `recall`. */
export interface BrainCandidates {
  readonly totals: {
    readonly pages: number;
    readonly passages: number;
    readonly sources: number;
    readonly characters: number;
  };
  readonly pages: readonly {
    readonly id: string;
    readonly kind: EntityKind;
    readonly name: string;
    readonly facts: readonly { readonly text: string; readonly sources: readonly SourceRef[] }[];
    readonly links: readonly {
      readonly relation: string;
      readonly outgoing: boolean;
      readonly id: string;
      readonly kind: EntityKind;
      readonly name: string;
    }[];
  }[];
  readonly found: readonly {
    readonly sourceId: string;
    readonly source: string;
    readonly part: number;
    readonly position: number;
    readonly heading: string | null;
    readonly content: string;
  }[];
}

/** A parte que uma execução de leitura recebe. */
export interface BrainPart {
  readonly source: string;
  readonly part: number;
  readonly parts: number;
  readonly content: string;
  /** Páginas que já existem e cujo nome aparece no texto. */
  readonly known: readonly { readonly kind: EntityKind; readonly name: string }[];
}

/** O que o Curador grava, já com as citações conferidas. */
export interface BrainEntry {
  readonly kind: EntityKind;
  readonly name: string;
  readonly facts: readonly { readonly text: string; readonly quote: string }[];
  readonly links: readonly {
    readonly relation: string;
    readonly kind: EntityKind;
    readonly name: string;
    readonly quote: string;
  }[];
}
/** `gone`: a fonte foi retirada durante a leitura. */
export type BrainWriteResult =
  | { readonly status: "ok"; readonly pages: number; readonly facts: number; readonly links: number }
  | { readonly status: "gone" };

/** O mapa curto que entra no fim das instruções de quem pode consultar o Cérebro. */
export interface BrainRouter {
  readonly sources: number;
  readonly kinds: readonly { readonly kind: EntityKind; readonly pages: number; readonly names: readonly string[] }[];
}

/** A parte do Cérebro na transação do tenant. */
export interface BrainTx {
  listBrainSources(): Promise<BrainSource[]>;
  /** `duplicate` se o mesmo conteúdo já está no workspace e ambiente. */
  insertBrainSource(input: {
    kind: SourceKind;
    name: string;
    url: string | null;
    sha256: string;
    characters: number;
    parts: number;
    passages: readonly Passage[];
  }): Promise<BrainSource | "duplicate">;
  insertBrainReading(sourceId: string, part: number, runId: string): Promise<void>;
  /** Apaga trechos e recibos e retira o que só dependia da fonte; `null` se ela não existe. */
  removeBrainSource(id: string): Promise<{ readonly facts: number; readonly links: number } | null>;
  /** Recibos de uma página, incluindo os das ligações que chegam nela. */
  listBrainReceipts(entityId: string): Promise<BrainReceipt[]>;
  brainCandidates(terms: readonly string[]): Promise<BrainCandidates>;
  /** O agente que lê as fontes; `null` se ainda não há ou se ele foi arquivado. */
  getBrainCurator(): Promise<string | null>;
  setBrainCurator(agentId: string): Promise<void>;
}

/** A parte do Cérebro na fila de execuções. Tudo confere o aluguel e lança `LeaseLost`. */
export interface BrainRuns {
  /** `null` se a fonte foi retirada ou se a execução não é de leitura. */
  brainPart(runId: string, token: number): Promise<BrainPart | null>;
  brainWrite(runId: string, token: number, entries: readonly BrainEntry[]): Promise<BrainWriteResult>;
  brainSearch(runId: string, token: number, terms: readonly string[]): Promise<BrainCandidates>;
  brainRouter(runId: string, token: number): Promise<BrainRouter>;
}

/** Porta que transforma um arquivo em texto com títulos `##`. Lança `UnreadableDocument`. */
export interface DocumentReader {
  read(file: { readonly name: string; readonly bytes: Uint8Array }): Promise<string>;
}
/** `empty`: não há texto (documento digitalizado); `protected`: pede senha. */
export type DocumentProblem = "unsupported" | "empty" | "protected" | "broken" | "too_large" | "timeout";
export class UnreadableDocument extends Error {
  readonly problem: DocumentProblem;
  constructor(problem: DocumentProblem) {
    super(`arquivo ilegível: ${problem}`);
    this.problem = problem;
  }
}
