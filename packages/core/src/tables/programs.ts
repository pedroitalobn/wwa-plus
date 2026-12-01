import { Effect } from "effect";
import { Forbidden, InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { COLUMN_TYPES, type OrgTableRecord, type TableAccess, type TableColumn } from "./types.ts";

/**
 * Tabelas da organização (spec 151). Quem chama já passou por `agents.run`; o acesso a cada tabela vem do dono da estrutura e dos times
 * com acesso de leitura ou escrita (doc 06 F3). Tabela sem acesso de leitura é indistinguível de inexistente.
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const MAX_TEXT = 2000;

export function accessOf(table: OrgTableRecord, userId: string, myTeams: readonly string[]): TableAccess | null {
  if (table.ownerUserId === userId) return "owner";
  const mine = table.grants.filter((g) => myTeams.includes(g.teamId));
  if (mine.some((g) => g.access === "write")) return "write";
  return mine.length > 0 ? "read" : null;
}
const canWrite = (a: TableAccess | null) => a === "owner" || a === "write";

function validColumns(columns: readonly TableColumn[]): string | null {
  if (columns.length < 1 || columns.length > 40) return "columns";
  const keys = new Set<string>();
  for (const c of columns) {
    if (!KEY.test(c.key) || keys.has(c.key)) return "columns";
    if (c.label.trim().length < 1 || c.label.length > 80) return "columns";
    if (!(COLUMN_TYPES as readonly string[]).includes(c.type)) return "columns";
    keys.add(c.key);
  }
  return null;
}

/** Confere os valores contra as colunas; devolve a coluna errada ou `null`. */
export function invalidValue(
  columns: readonly TableColumn[],
  values: Readonly<Record<string, unknown>>,
): string | null {
  const entries = Object.entries(values);
  if (entries.length === 0) return "values";
  for (const [key, value] of entries) {
    const column = columns.find((c) => c.key === key);
    if (column === undefined) return key;
    if (column.type === "number" && (typeof value !== "number" || !Number.isFinite(value))) return key;
    if (column.type === "boolean" && typeof value !== "boolean") return key;
    if (column.type === "text" && (typeof value !== "string" || value.length > MAX_TEXT)) return key;
    if (column.type === "date" && (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))) return key;
  }
  return null;
}

/** Carrega a tabela e o acesso da pessoa; `null` quando ela não pode nem ler. */
async function load(tx: TenantTx, ctx: TenantContext, id: string) {
  const table = await tx.getOrgTable(id);
  if (table === null) return null;
  const access = accessOf(table, ctx.userId, await tx.listMyTeamIds());
  return access === null ? null : { table, access };
}

export const listTables = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => {
    const [tables, teams] = await Promise.all([tx.listOrgTables(), tx.listMyTeamIds()]);
    return tables.flatMap((table) => {
      const access = accessOf(table, ctx.userId, teams);
      return access === null ? [] : [{ table, access }];
    });
  });

export const createTable = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { name: string; columns: readonly TableColumn[] },
) =>
  Effect.gen(function* () {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) return yield* Effect.fail(new InvalidInput({ field: "name" }));
    const columns = input.columns.map((c) => ({ key: c.key.trim(), label: c.label.trim(), type: c.type }));
    const bad = validColumns(columns);
    if (bad !== null) return yield* Effect.fail(new InvalidInput({ field: bad }));
    const created = yield* inTenant(store, ctx, async (tx) => {
      const table = await tx.insertOrgTable({ name, columns });
      if (table === "name_taken") return table;
      await tx.appendAudit({
        action: "table.created",
        targetType: "org_table",
        targetId: table.id,
        data: { name, columns: columns.map((c) => c.key) },
      });
      return table;
    });
    if (created === "name_taken") return yield* Effect.fail(new InvalidInput({ field: "name" }));
    return created;
  });

export const getTable = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    const r = yield* inTenant(store, ctx, async (tx) => {
      const found = await load(tx, ctx, id);
      if (found === null) return null;
      const [rows, history] = await Promise.all([tx.listOrgTableRows(id), tx.listTableHistory(id)]);
      return { ...found, rows, history };
    });
    if (r === null) return yield* Effect.fail(new NotFound());
    return r;
  });

/** Só o dono da estrutura acrescenta colunas. */
export const addColumn = (store: TenancyStore, ctx: TenantContext, id: string, column: TableColumn) =>
  Effect.gen(function* () {
    const r = yield* inTenant(store, ctx, async (tx) => {
      const found = await load(tx, ctx, id);
      if (found === null) return "not_found" as const;
      if (found.access !== "owner") return "forbidden" as const;
      const columns = [
        ...found.table.columns,
        { key: column.key.trim(), label: column.label.trim(), type: column.type },
      ];
      if (validColumns(columns) !== null) return "invalid" as const;
      await tx.updateOrgTableColumns(id, columns);
      await tx.appendAudit({
        action: "table.column_added",
        targetType: "org_table",
        targetId: id,
        data: { key: column.key },
      });
      return "ok" as const;
    });
    if (r === "not_found") return yield* Effect.fail(new NotFound());
    if (r === "forbidden") return yield* Effect.fail(new Forbidden());
    if (r === "invalid") return yield* Effect.fail(new InvalidInput({ field: "column" }));
  });

/** Acesso de um time (ler, escrever ou nenhum); só o dono da estrutura decide. */
export const setTableAccess = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; teamId: string; access: "read" | "write" | null },
) =>
  Effect.gen(function* () {
    const r = yield* inTenant(store, ctx, async (tx) => {
      const found = await load(tx, ctx, input.id);
      if (found === null) return "not_found" as const;
      if (found.access !== "owner") return "forbidden" as const;
      if (!(await tx.hasTeam(input.teamId))) return "invalid" as const;
      await tx.setOrgTableGrant(input.id, input.teamId, input.access);
      await tx.appendAudit({
        action: "table.access_changed",
        targetType: "org_table",
        targetId: input.id,
        data: { teamId: input.teamId, access: input.access },
      });
      return "ok" as const;
    });
    if (r === "not_found") return yield* Effect.fail(new NotFound());
    if (r === "forbidden") return yield* Effect.fail(new Forbidden());
    if (r === "invalid") return yield* Effect.fail(new InvalidInput({ field: "teamId" }));
  });

type RowChange =
  | { kind: "insert"; values: Readonly<Record<string, unknown>> }
  | { kind: "update"; rowId: string; values: Readonly<Record<string, unknown>> }
  | { kind: "delete"; rowId: string };

/** Inserir, editar (nova versão) ou apagar (exclusão lógica) uma linha: precisa de acesso de escrita. */
export const changeRow = (store: TenancyStore, ctx: TenantContext, tableId: string, change: RowChange) =>
  Effect.gen(function* () {
    const r = yield* inTenant(store, ctx, async (tx) => {
      const found = await load(tx, ctx, tableId);
      if (found === null) return { status: "not_found" as const };
      if (!canWrite(found.access)) return { status: "forbidden" as const };
      if (change.kind !== "delete") {
        const bad = invalidValue(found.table.columns, change.values);
        if (bad !== null) return { status: "invalid" as const, field: bad };
      }
      if (change.kind === "insert") {
        const row = await tx.insertOrgTableRow(tableId, change.values);
        await tx.appendAudit({
          action: "table.row_inserted",
          targetType: "org_table",
          targetId: tableId,
          data: { rowId: row.id, values: change.values },
        });
        return { status: "ok" as const, row };
      }
      if (change.kind === "update") {
        const row = await tx.updateOrgTableRow(tableId, change.rowId, change.values);
        if (row === null) return { status: "not_found" as const };
        await tx.appendAudit({
          action: "table.row_updated",
          targetType: "org_table",
          targetId: tableId,
          data: { rowId: row.id, version: row.version, values: change.values },
        });
        return { status: "ok" as const, row };
      }
      if (!(await tx.deleteOrgTableRow(tableId, change.rowId))) return { status: "not_found" as const };
      await tx.appendAudit({
        action: "table.row_deleted",
        targetType: "org_table",
        targetId: tableId,
        data: { rowId: change.rowId },
      });
      return { status: "ok" as const, row: null };
    });
    if (r.status === "not_found") return yield* Effect.fail(new NotFound());
    if (r.status === "forbidden") return yield* Effect.fail(new Forbidden());
    if (r.status === "invalid") return yield* Effect.fail(new InvalidInput({ field: r.field }));
    return r.row;
  });
