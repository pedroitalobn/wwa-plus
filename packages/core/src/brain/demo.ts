import type { ModelTurn } from "../harness/types.ts";
import type { EntityKind } from "../map/types.ts";
import { SOURCES_MARK } from "./curation.ts";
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

const FLAG = /^\s*sinalize\s+(?:a\s+p[áa]gina\s+|a\s+skill\s+)?(.+?):\s*(.+?)(?:\s+deveria\s+ser:\s*(.+?))?\s*$/iu;
/** "Sinalize a página Loja Azul: o prazo mudou. Deveria ser: Prazo de entrega: 10 dias úteis" (spec 117). */
export function demoFlag(task: string): Record<string, unknown> | null {
  const m = FLAG.exec(task);
  if (m === null) return null;
  return {
    problem: /\b(falta|faltou|faltando|n[ãa]o\s+tem)\b/iu.test(m[2] ?? "") ? "missing" : "wrong",
    subject: m[1],
    detail: m[2],
    evidence: "Dito na tarefa.",
    ...(m[3] === undefined ? {} : { suggestion: m[3] }),
  };
}

const labelOf = (line: string) => fold(line.split(":")[0] ?? "").trim();
/** Turno da curadoria: ler, achar nas fontes a linha igual à sugestão e fechar. Não entende o que a linha quer dizer. */
export function demoCurationTurn(tools: readonly { name: string; content: string }[]): ModelTurn {
  const last = tools.at(-1);
  if (last === undefined)
    return {
      type: "tools",
      text: "Vou ler o sinal.",
      calls: [{ id: "sinal-ler", name: "signal_read", arguments: {} }],
    };
  const at = last.content.indexOf(SOURCES_MARK);
  if (last.name !== "signal_read" || at < 0) return { type: "final", text: last.content };
  const head = last.content.slice(0, at).split("\n");
  const field = (name: string) => head.find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2) ?? null;
  const suggestion = field("Sugestão");
  const close = (args: Record<string, unknown>): ModelTurn => ({
    type: "tools",
    text: "Vou fechar o sinal.",
    calls: [{ id: "sinal-fechar", name: "signal_close", arguments: args }],
  });
  if (suggestion === null)
    return close({ action: "keep", reason: "O modelo de demonstração só confere sinais que trazem uma sugestão." });
  if (head.some((l) => l.startsWith("Skill ")))
    return close({ action: "add", text: suggestion, reason: "Alguém sinalizou que isto falta na skill." });
  const facts = head.flatMap((l) => {
    const m = /^(\d+)\. (.+) \((?:fonte|escrito)[^()]*\)$/.exec(l);
    return m === null ? [] : [{ number: Number(m[1]), text: m[2] ?? "" }];
  });
  if (facts.some((f) => fold(f.text) === fold(suggestion)))
    return close({ action: "keep", reason: "A página já diz isso." });
  const quote = last.content
    .slice(at)
    .split("\n")
    .map((l) => l.replace(/^\s*[-*•]\s+/, "").trim())
    .find((l) => fold(l) === fold(suggestion));
  // Quem sinaliza na tela aponta o fato entre aspas; sem isso, vale o mesmo rótulo antes dos dois pontos.
  const old =
    facts.find((f) => head.some((l) => l.includes(`"${f.text}"`))) ??
    (suggestion.includes(":") ? facts.find((f) => labelOf(f.text) === labelOf(suggestion)) : undefined);
  return close({
    ...(old === undefined ? { action: "add" } : { action: "correct", fact: old.number }),
    text: quote ?? suggestion,
    ...(quote === undefined ? {} : { quote }),
    ...(head.includes("Ainda não existe página com esse nome.")
      ? { page: { kind: "cliente", name: field("Assunto") } }
      : {}),
    reason: quote === undefined ? "Nenhuma fonte diz isso com estas palavras." : "Uma fonte diz exatamente isso.",
  });
}
