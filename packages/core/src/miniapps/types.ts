/** Mini apps (specs 122 e 123, fase E6-002). */

/** Capacidades do manifesto (doc 31). Nesta fase o runtime entrega `banco` e `quem_ve`; as outras são recusadas na verificação. */
export const CAPABILITIES = [
  "dados",
  "banco",
  "sala",
  "quem_ve",
  "agente",
  "acoes",
  "arquivos",
  "downloads",
  "agenda",
] as const;
export type Capability = (typeof CAPABILITIES)[number];
export const RUNTIME_CAPABILITIES: readonly Capability[] = ["banco", "quem_ve"];

export interface MiniAppRecord {
  readonly id: string;
  readonly agentId: string;
  readonly runId: string | null;
  readonly title: string;
  readonly currentVersion: number;
  /** `null` enquanto ninguém aprovou o manifesto atual. */
  readonly approvedCapabilities: readonly string[] | null;
  readonly approvedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface MiniAppVersion {
  readonly version: number;
  readonly source: string;
  readonly capabilities: readonly string[];
  readonly runId: string | null;
  readonly note: string | null;
  readonly createdAt: Date;
}

export interface MiniAppData {
  readonly id: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly createdBy: string | null;
  readonly publicationId: string | null;
  readonly createdAt: Date;
}

/** Um achado da checagem de dados sensíveis: o tipo, onde está e um trecho mascarado. `segredo` bloqueia a publicação. */
export interface Finding {
  readonly kind: "cpf" | "email" | "telefone" | "cartao" | "segredo" | "valor";
  readonly where: string;
  readonly excerpt: string;
}

export type PublicationStatus = "pending" | "active" | "rejected" | "revoked";
export interface Publication {
  readonly id: string;
  readonly appId: string;
  readonly version: number;
  readonly token: string;
  readonly expiresAt: Date;
  readonly status: PublicationStatus;
  readonly requestedBy: string;
  readonly decidedBy: string | null;
  readonly decidedAt: Date | null;
  readonly findings: readonly Finding[];
  readonly createdAt: Date;
}

export interface MiniAppWrite {
  readonly appId: string | null;
  readonly title: string;
  readonly source: string;
  readonly capabilities: readonly string[];
  readonly note: string | null;
}
export type MiniAppWriteResult =
  | { readonly status: "ok"; readonly appId: string; readonly version: number }
  | { readonly status: "invalid" | "not_found" };

/** O que o visitante de fora recebe: só o app, na versão publicada. */
export interface PublicMiniApp {
  readonly title: string;
  readonly source: string;
  readonly capabilities: readonly string[];
  readonly expiresAt: Date;
}
