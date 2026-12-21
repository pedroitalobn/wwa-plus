import type { ModelTurn } from "../harness/types.ts";
import type { EntityKind } from "../map/types.ts";
import { ROUTER_TITLE } from "./recall.ts";
import { fold } from "./text.ts";
import { CONTENT_MARK } from "./tools.ts";
import type { BrainEntry } from "./types.ts";

/**
 * O que o modelo de demonstração sabe fazer com o Cérebro: ler formas explícitas ("Cliente: Loja Azul", com uma linha por fato embaixo) e
 * repassar o que a busca achou. Não entende texto corrido; a tela avisa.
 */
const KINDS: Readonly<Record<string, EntityKind>> = {
  cliente: "cliente",
  customer: "cliente",
  produto: "produto",
  producto: "produto",
  product: "produto",
  contrato: "contrato",
  contract: "contrato",
  processo: "processo",
  proceso: "processo",
  process: "processo",
  pessoa: "pessoa",
  persona: "pessoa",
  person: "pessoa",
  fornecedor: "fornecedor",
  proveedor: "fornecedor",
  supplier: "fornecedor",
  politica: "politica",
  policy: "politica",
};
const NAMES = Object.keys(KINDS).join("|");
const PAGE = new RegExp(`^(?:${NAMES}):\\s*(.{1,120})$`);
const LINK = new RegExp(`^(.{1,80}?)\\s*(?:->|→)\\s*(${NAMES})\\s+(.{1,120})$`);

export function demoEntries(content: string): BrainEntry[] {
  type Open = {
    kind: EntityKind;
    name: string;
    facts: BrainEntry["facts"][number][];
    links: BrainEntry["links"][number][];
  };
  const entries: Open[] = [];
  let current: Open | null = null;
  for (const raw of content.split("\n")) {
    const line = raw
      .replace(/^#{1,6}\s+/, "")
      .replace(/^\s*[-*•]\s+/, "")
      .trim();
    if (line === "") continue;
    const kind = KINDS[fold(line.split(":")[0] ?? "").trim()];
    if (kind !== undefined && PAGE.test(fold(line))) {
      const name = line.slice(line.indexOf(":") + 1).trim();
      current = entries.find((e) => e.kind === kind && e.name === name) ?? null;
      if (current === null) {
        current = { kind, name, facts: [], links: [] };
        entries.push(current);
      }
      continue;
    }
    if (/^#{1,6}\s/.test(raw)) current = null;
    if (current === null) continue;
    const arrow = LINK.exec(fold(line));
    const target = arrow === null ? undefined : KINDS[arrow[2] ?? ""];
    if (arrow !== null && target !== undefined) {
      const right = line.split(/->|→/)[1]?.trim() ?? "";
      const relation = line.split(/->|→/)[0]?.trim() ?? "";
      current.links.push({ relation, kind: target, name: right.slice(right.indexOf(" ") + 1).trim(), quote: line });
    } else current.facts.push({ text: line, quote: line });
  }
  return entries;
}

/** Turno da leitura: ler, gravar, terminar com o que a ferramenta respondeu. */
export function demoReadingTurn(tools: readonly { name: string; content: string }[]): ModelTurn {
  const last = tools.at(-1);
  if (last === undefined)
    return {
      type: "tools",
      text: "Vou ler a fonte.",
      calls: [{ id: "cerebro-ler", name: "brain_read", arguments: {} }],
    };
  if (last.name !== "brain_read") return { type: "final", text: last.content };
  const at = last.content.indexOf(CONTENT_MARK);
  const entries = at < 0 ? [] : demoEntries(last.content.slice(at + CONTENT_MARK.length));
  if (entries.length === 0)
    return {
      type: "final",
      text: at < 0 ? last.content : 'Li a fonte. O modelo de demonstração só reconhece linhas como "Cliente: Nome".',
    };
  return {
    type: "tools",
    text: "Vou gravar.",
    calls: [{ id: "cerebro-gravar", name: "brain_write", arguments: { entries } }],
  };
}

const ASK =
  /^\s*(?:(?:consulte|pergunte\s+a)o?\s+(?:o\s+)?c[ée]rebro:?\s*(.+)|((?:qual|quais|quem|quando|quanto|quantos|o\s+que|como|onde)\s.+\?))\s*$/iu;
/** A pergunta para o Cérebro, se a tarefa for uma e as instruções disserem que ele existe. */
export function demoQuestion(task: string, instructions: string): string | null {
  if (!instructions.includes(ROUTER_TITLE)) return null;
  const m = ASK.exec(task);
  return m === null ? null : (m[1] ?? m[2] ?? "").trim();
}
/** A resposta com a página citada, montada do que a busca devolveu. */
export function demoAnswer(found: string): string {
  const lines = found.split("\n");
  const page = lines.findIndex((l) => l.startsWith("Página ["));
  const missing = lines.find((l) => l.startsWith("Não achei nada sobre"));
  if (page < 0) return missing ?? "Não encontrei isso no Cérebro.";
  const link = /\[[^\]]+\]\([^)]+\)/.exec(lines[page] ?? "")?.[0] ?? "";
  const facts: string[] = [];
  for (const l of lines.slice(page + 1)) {
    if (!l.startsWith("- ")) break;
    facts.push(l);
  }
  return [`Segundo a página ${link}:`, ...facts, ...(missing === undefined ? [] : ["", missing])].join("\n");
}
