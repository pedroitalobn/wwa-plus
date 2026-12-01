import { oc } from "@orpc/contract";
import { z } from "zod";

/** Tabelas da organização (spec 151). Tudo exige `agents.run`; o acesso a cada tabela vem do dono e dos times com acesso. */
export const columnType = z.enum(["text", "number", "date", "boolean"]);
export const tableColumn = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(80),
  type: columnType,
});
export const tableAccess = z.enum(["owner", "write", "read"]);
const at = z.iso.datetime({ offset: true });

export const orgTable = z.object({
  id: z.uuid(),
  name: z.string(),
  columns: z.array(tableColumn),
  ownerUserId: z.uuid(),
  createdAt: at,
  grants: z.array(z.object({ teamId: z.uuid(), access: z.enum(["read", "write"]) })),
  access: tableAccess,
});
export const tableRow = z.object({
  id: z.uuid(),
  data: z.record(z.string(), z.unknown()),
  version: z.number().int(),
  createdByKind: z.enum(["person", "agent"]),
  createdBy: z.uuid(),
  createdAt: at,
  updatedAt: at,
});
export const tableHistoryEntry = z.object({
  actorId: z.uuid(),
  actorKind: z.enum(["person", "agent"]),
  action: z.string(),
  at,
  data: z.unknown(),
});
export type OrgTable = z.infer<typeof orgTable>;
export type TableRow = z.infer<typeof tableRow>;
export type TableColumn = z.infer<typeof tableColumn>;
export type TableHistoryEntry = z.infer<typeof tableHistoryEntry>;

const values = z.record(z.string(), z.union([z.string().max(2000), z.number(), z.boolean()]));
const idInput = z.object({ id: z.string() });

export const tablesContract = {
  list: oc.output(z.array(orgTable)),
  create: oc
    .input(z.object({ name: z.string().trim().min(1).max(80), columns: z.array(tableColumn).min(1).max(40) }))
    .output(orgTable),
  get: oc
    .input(idInput)
    .output(z.object({ table: orgTable, rows: z.array(tableRow), history: z.array(tableHistoryEntry) })),
  /** Só o dono da estrutura. */
  addColumn: oc.input(idInput.extend({ column: tableColumn })).output(idInput),
  /** Acesso de um time; `null` tira. Só o dono da estrutura. */
  setAccess: oc
    .input(idInput.extend({ teamId: z.string(), access: z.enum(["read", "write"]).nullable() }))
    .output(idInput),
  insertRow: oc.input(idInput.extend({ values })).output(tableRow),
  updateRow: oc.input(idInput.extend({ rowId: z.string(), values })).output(tableRow),
  deleteRow: oc.input(idInput.extend({ rowId: z.string() })).output(z.object({ rowId: z.string() })),
};
