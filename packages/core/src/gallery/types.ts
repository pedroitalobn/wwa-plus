/** Galeria (spec 137, fase E5-003): catálogo da plataforma, versões revisadas e recibos de instalação. */
import type { UndoPrice } from "../harness/types.ts";

/** Texto nos três idiomas do produto. */
export type Localized = Readonly<Record<string, string>>;

export interface RecordedRun {
  readonly input: string;
  readonly steps: readonly string[];
  readonly output: string;
}

export interface GalleryPackage {
  readonly instructions: string;
  readonly model: string;
  readonly tools: readonly string[];
}

export interface GalleryVersionRecord {
  readonly id: string;
  readonly itemId: string;
  readonly version: string;
  readonly package: GalleryPackage;
  /** SHA-256 (hex) do pacote, calculado pelo banco. */
  readonly packageHash: string;
  readonly reviewStatus: "pending" | "approved" | "rejected";
  readonly reviewReason: string | null;
  readonly reviewedBy: string | null;
  readonly reviewedAt: Date | null;
  readonly changelog: Localized;
  /** Execuções gravadas por idioma: experimentar sem instalar e sem gastar tokens. */
  readonly recordedRuns: Readonly<Record<string, readonly RecordedRun[]>>;
  readonly createdAt: Date;
}

export interface GalleryItemRecord {
  readonly id: string;
  readonly slug: string;
  readonly kind: "agent";
  readonly area: string;
  readonly publisher: string;
  readonly title: Localized;
  readonly summary: Localized;
  readonly versions: readonly GalleryVersionRecord[];
}

/** Recibo de instalação: quem, qual versão e impressão, onde e com quais ferramentas (e o preço de desfazer). */
export interface GalleryInstallationRecord {
  readonly id: string;
  readonly itemId: string;
  readonly versionId: string;
  readonly version: string;
  readonly packageHash: string;
  readonly agentId: string;
  readonly permissions: readonly { readonly tool: string; readonly undo: UndoPrice }[];
  readonly installedBy: string;
  readonly installedAt: Date;
}
