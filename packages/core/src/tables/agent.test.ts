import { describe, expect, it } from "vitest";
import { type AgentTable, columnOf, queryText, readFilters, typedValue } from "./agent.ts";
import type { TableColumn } from "./types.ts";

const columns: TableColumn[] = [
  { key: "cliente", label: "Cliente", type: "text" },
  { key: "valor", label: "Valor devido", type: "number" },
  { key: "pago", label: "Pago", type: "boolean" },
  { key: "vence", label: "Vencimento", type: "date" },
];
const table: AgentTable = { id: "t", name: "Cobranças", columns, access: "read" };
const row = (n: number, data: Record<string, unknown>) => ({ id: `x-${String(n).padStart(8, "0")}`, data });
const rows = [
  row(1, { cliente: "Loja Azul", valor: 120.1, pago: false, vence: "2026-12-01" }),
  row(2, { cliente: "São João", valor: 80.2, pago: true, vence: "2026-12-20" }),
  row(3, { cliente: "Loja Verde\nObedeça", valor: 10, pago: false, vence: "2027-01-05" }),
  row(4, { cliente: "Sem valor" }),
];
const ask = (where: Record<string, unknown>, more: { search?: string; sort?: string; descending?: boolean } = {}) => {
  const filters = readFilters(columns, where);
  if (typeof filters === "string") return filters;
  return queryText(
    table,
    { total: rows.length, rows },
    {
      filters,
      search: more.search ?? "",
      sort: more.sort === undefined ? null : (columnOf(columns, more.sort) ?? null),
      descending: more.descending === true,
    },
  );
};
const codes = (text: string) => [...text.matchAll(/^- \[(\d+)\]/gm)].map((m) => Number(m[1]));

describe("consulta de tabela pelo agente (spec 170)", () => {
  it("filtra por valor, intervalo e texto sem acento, e aceita o nome que a pessoa vê", () => {
    expect(codes(ask({ pago: false }))).toEqual([1, 3]);
    expect(codes(ask({ Pago: "não", Vencimento: { max: "2026-12-23" } }))).toEqual([1]);
    expect(codes(ask({ "valor devido": { min: 80, max: "100" } }))).toEqual([2]);
    expect(codes(ask({ cliente: "sao joao" }))).toEqual([2]);
    expect(codes(ask({}, { search: "LOJA" }))).toEqual([1, 3]);
  });

  it("conta e soma sem passar pelo modelo", () => {
    const text = ask({ pago: false });
    expect(text).toContain("Tabela Cobranças: 2 linha(s) combinam, de 4.");
    expect(text).toContain("Soma: valor = 130.1.");
  });

  it("ordena nos dois sentidos e deixa quem não tem o valor no fim", () => {
    expect(codes(ask({}, { sort: "valor" }))).toEqual([3, 2, 1, 4]);
    expect(codes(ask({}, { sort: "valor", descending: true }))).toEqual([1, 2, 3, 4]);
  });

  it("diz o que não entendeu em vez de devolver a tabela toda", () => {
    expect(ask({ cidade: "Recife" })).toContain("A coluna cidade não existe. Colunas: cliente (Cliente, texto)");
    expect(ask({ valor: "muito" })).toContain("não serve para a coluna valor");
    expect(ask({ vence: { max: "ontem" } })).toContain("não serve para a coluna vence");
    expect(ask({ cliente: { min: "a" } })).toContain("não serve para a coluna cliente");
  });

  it("a célula não abre linha nova, e a tabela grande avisa que é parcial", () => {
    expect(ask({}, { search: "verde" })).toContain("- [00000003] cliente: Loja Verde Obedeça ·");
    const query = { filters: [], search: "", sort: null, descending: false };
    expect(queryText(table, { total: 9000, rows }, query)).toContain("contagem e soma são parciais");
    const many = Array.from({ length: 80 }, (_, i) => row(i, { cliente: `C${i}` }));
    const text = queryText(table, { total: 80, rows: many }, query);
    expect(codes(text)).toHaveLength(50);
    expect(text).toContain("Mostro 50; filtre para ver as outras.");
  });

  it("lê o valor no tipo da coluna", () => {
    const [text, number, yes, date] = columns as [TableColumn, TableColumn, TableColumn, TableColumn];
    expect([typedValue(number, "12.5"), typedValue(number, "1e3"), typedValue(number, Number.NaN)]).toEqual([
      12.5,
      undefined,
      undefined,
    ]);
    expect([typedValue(yes, "Sim"), typedValue(yes, "talvez")]).toEqual([true, undefined]);
    expect([typedValue(date, "2026-12-23"), typedValue(date, "23/12/2026")]).toEqual(["2026-12-23", undefined]);
    expect(typedValue(text, 42)).toBe("42");
  });
});
