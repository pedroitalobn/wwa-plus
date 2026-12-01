/** Tabelas da organização (spec 151, fase E6-006). */
export const COLUMN_TYPES = ["text", "number", "date", "boolean"] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export interface TableColumn {
  readonly key: string;
  readonly label: string;
  readonly type: ColumnType;
}

export type TableAccess = "owner" | "write" | "read";

export interface OrgTableRecord {
  readonly id: string;
  readonly name: string;
  readonly columns: readonly TableColumn[];
  /** Dono da estrutura: só ele muda colunas e acessos. */
  readonly ownerUserId: string;
  readonly createdAt: Date;
  readonly grants: readonly { readonly teamId: string; readonly access: "read" | "write" }[];
}

export interface OrgTableRow {
  readonly id: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly version: number;
  readonly createdByKind: "person" | "agent";
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Uma mudança da tabela na auditoria (estrutura, acesso e linhas). */
export interface TableHistoryEntry {
  readonly actorId: string;
  readonly actorKind: "person" | "agent";
  readonly action: string;
  readonly at: Date;
  readonly data: unknown;
}

/** Resposta do armazenamento quando um agente insere pela execução (spec 151). */
export type TableInsertResult =
  | { readonly status: "ok"; readonly rowId: string }
  | { readonly status: "not_found" | "forbidden" }
  | { readonly status: "invalid"; readonly field: string };
