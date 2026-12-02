/** Artefatos de tipo (spec 121, fase E5-005). */
export const ARTIFACT_KINDS = ["documento", "relatorio", "apresentacao"] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];
export type ExportFormat = "pdf" | "pptx";

/** Formatos de escritório de cada tipo (doc 31): documento → PDF; relatório → PDF e PPTX; apresentação → PPTX e PDF. */
export const EXPORTS: Readonly<Record<ArtifactKind, readonly ExportFormat[]>> = {
  documento: ["pdf"],
  relatorio: ["pdf", "pptx"],
  apresentacao: ["pptx", "pdf"],
};

export interface ArtifactRecord {
  readonly id: string;
  readonly agentId: string;
  readonly runId: string | null;
  readonly kind: ArtifactKind;
  readonly title: string;
  readonly currentVersion: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ArtifactVersion {
  readonly version: number;
  readonly content: string;
  readonly authorKind: "agent" | "person";
  readonly authorId: string;
  readonly runId: string | null;
  readonly note: string | null;
  readonly createdAt: Date;
}

export interface ArtifactComment {
  readonly id: string;
  readonly version: number;
  readonly excerpt: string;
  readonly body: string;
  readonly createdBy: string;
  readonly status: "open" | "applied";
  readonly appliedVersion: number | null;
  readonly runId: string | null;
  readonly createdAt: Date;
}

export interface ArtifactWrite {
  readonly artifactId: string | null;
  readonly kind: string;
  readonly title: string;
  readonly content: string;
  readonly note: string | null;
}
export type ArtifactWriteResult =
  | { readonly status: "ok"; readonly artifactId: string; readonly version: number }
  | { readonly status: "invalid" | "not_found" };

/** O que o exportador recebe: o tipo cuida do visual; o conteúdo é markdown simples (títulos, listas, parágrafos). */
export interface ExportDocument {
  readonly title: string;
  readonly kind: ArtifactKind;
  readonly markdown: string;
  readonly version: number;
}

/** Porta de exportação para formatos de escritório. */
export interface DocumentExporter {
  pdf(doc: ExportDocument): Promise<Uint8Array>;
  pptx(doc: ExportDocument): Promise<Uint8Array>;
}
