import { NOTES_TITLE } from "../settings/notes.ts";
import type { ModelMessage, ModelTurn } from "./types.ts";

/** "cliente=Loja X; valor=120; pago=false" */
export function demoValues(text: string): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const pair of text.split(";")) {
    const [key, ...rest] = pair.split("=");
    const raw = rest.join("=").trim();
    if (key === undefined || key.trim() === "") continue;
    values[key.trim()] = /^-?\d+(?:\.\d+)?$/.test(raw)
      ? Number(raw)
      : raw === "true"
        ? true
        : raw === "false"
          ? false
          : raw;
  }
  return values;
}

/** As frases do modelo de demonstração que usam o que o agente guardou (spec 170); `null` = não é uma delas. */
export function demoStored(task: string, messages: readonly ModelMessage[]): ModelTurn | null {
  const last = messages.findLast((m) => m.role === "tool");
  const use = (name: string, args: Record<string, unknown>, text: string): ModelTurn => ({
    type: "tools",
    text,
    calls: [{ id: `${name}-1`, name, arguments: args }],
  });
  if (/do\s+que\s+voc[eê]\s+(?:se\s+)?lembra/iu.test(task)) {
    const system = messages.find((m) => m.role === "system")?.content ?? "";
    const known = system.includes(NOTES_TITLE) ? system.slice(system.indexOf(NOTES_TITLE)) : "";
    const notes = [...known.matchAll(/^- \[[0-9a-f]{8}\] (.+)$/gmu)].map((m) => m[1] ?? "");
    return {
      type: "final",
      text: notes.length === 0 ? "Ainda não guardei nada." : `Lembro disto: ${notes.join("; ")}.`,
    };
  }
  const swap = /^\s*troque\s+a\s+anota[çc][ãa]o\s+(.+?)\s+por:\s*(.+)$/iu.exec(task);
  if (swap !== null) {
    if (last !== undefined) return { type: "final", text: last.content };
    const system = messages.find((m) => m.role === "system")?.content ?? "";
    const line = system.split("\n").find((l) => /^- \[[0-9a-f]{8}\]/.test(l) && l.includes(swap[1] ?? ""));
    return use("remember", { content: swap[2] ?? "", replaces: line?.slice(3, 11) ?? "" }, "Vou trocar a anotação.");
  }
  const fix = /corrija\s+na\s+tabela\s+(.+?)\s+a\s+linha\s+de\s+([^:]+?):\s*(.+)$/iu.exec(task);
  if (fix !== null) {
    if (last?.name === "table_update") return { type: "final", text: last.content };
    if (last === undefined) return use("table_read", { table: fix[1], search: fix[2] }, "Vou achar a linha.");
    const row = /^- \[([0-9a-f]{8})\]/m.exec(last.content)?.[1];
    return row === undefined
      ? { type: "final", text: last.content }
      : use("table_update", { table: fix[1], row, values: demoValues(fix[3] ?? "") }, "Vou corrigir a linha.");
  }
  const read = /consulte\s+a\s+tabela\s+(.+?)(?:\s+com\s+(.+?))?\.?\s*$/iu.exec(task);
  if (read !== null)
    return last !== undefined
      ? { type: "final", text: last.content }
      : use("table_read", { table: read[1], search: read[2] ?? "" }, "Vou consultar a tabela.");
  const file = /leia\s+o\s+arquivo\s+(.+?)\s*$/iu.exec(task);
  if (file !== null)
    return last !== undefined
      ? { type: "final", text: last.content }
      : use("file_read", { name: file[1] }, "Vou ler o arquivo.");
  return null;
}
