import type { Passage } from "./types.ts";

/** Sem acento e em minúsculas, como `wwa_fold` no banco. */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase();

/** "Loja Azul Ltda." e "loja azul" são a mesma entidade; como `wwa_name_key` no banco. */
export function nameKey(name: string): string {
  const key = fold(name)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ (ltda|me|epp|eireli|s a|sa|inc|llc|ltd|sl|srl)$/, "");
  return key === "" ? name.trim().toLowerCase() : key;
}

/** Limites de uma fonte: o que o Curador lê de uma vez, o trecho que a busca devolve e o tamanho total. */
export const PART_CHARACTERS = 10_000;
export const PASSAGE_CHARACTERS = 1_200;
export const SOURCE_CHARACTERS = 500_000;

/** Texto limpo: quebras de linha únicas, sem caracteres de controle (o Postgres recusa o nulo) e sem espaço sobrando. */
export const cleanText = (text: string) =>
  text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: são justamente os caracteres de controle que saem
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufeff]/g, "")
    .replace(/[\t\u00a0\u2000-\u200a]+/g, " ")
    .replace(/ *\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Corta em pedaços de até `size`, de preferência no fim de uma linha, de uma frase ou de uma palavra. */
function chop(text: string, size: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > size) {
    const window = rest.slice(0, size);
    const floor = size / 2;
    const at = [window.lastIndexOf("\n"), window.lastIndexOf(". ") + 1, window.lastIndexOf(" ")].find((i) => i > floor);
    let cut = at ?? size;
    // Nunca no meio de um par substituto.
    if (at === undefined && /[\ud800-\udbff]/.test(rest[cut - 1] ?? "")) cut -= 1;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest !== "") out.push(rest);
  return out.filter((p) => p !== "");
}

/** Divide o texto em trechos com o título da seção, e os trechos em partes. */
export function splitSource(text: string): Passage[] {
  const blocks: { heading: string | null; content: string }[] = [];
  let heading: string | null = null;
  let lines: string[] = [];
  const flush = () => {
    const paragraphs = lines
      .join("\n")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p !== "")
      .flatMap((p) => chop(p, PASSAGE_CHARACTERS));
    let current = "";
    for (const p of paragraphs) {
      if (current !== "" && current.length + p.length + 2 > PASSAGE_CHARACTERS) {
        blocks.push({ heading, content: current });
        current = "";
      }
      current = current === "" ? p : `${current}\n\n${p}`;
    }
    if (current !== "") blocks.push({ heading, content: current });
    lines = [];
  };
  for (const line of cleanText(text).split("\n")) {
    const title = /^#{1,6}\s+(.+)$/.exec(line)?.[1]?.trim();
    if (title === undefined) {
      lines.push(line);
      continue;
    }
    // Um título sem texto embaixo também é conteúdo.
    if (heading !== null && lines.every((l) => l.trim() === "")) blocks.push({ heading: null, content: heading });
    flush();
    heading = title.slice(0, 200);
  }
  if (heading !== null && lines.every((l) => l.trim() === "")) blocks.push({ heading: null, content: heading });
  flush();

  let part = 1;
  let size = 0;
  return blocks.map((b, i) => {
    const length = b.content.length + (b.heading?.length ?? 0) + 6;
    if (size > 0 && size + length > PART_CHARACTERS) {
      part += 1;
      size = 0;
    }
    size += length;
    return { part, position: i + 1, ...b };
  });
}

/** O texto de uma parte, como o Curador recebe e como as citações são conferidas. Igual ao da função `wwa_run_brain_part`. */
export const partText = (passages: readonly Passage[]) =>
  passages.map((p) => (p.heading === null ? p.content : `## ${p.heading}\n${p.content}`)).join("\n\n");

/** Para comparar citações: só o espaço, a caixa e o desenho de aspas e traços podem mudar. */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\u201c\u201d\u00ab\u00bb]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
const numbers = (text: string) => [...text.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => (m[0] ?? "").replace(/[.,]/g, ""));

const MIN_QUOTE = 8;
/**
 * A prova de um fato: a citação existe no texto e todo número do fato está nela. Devolve o que falhou, ou `null`. É o que impede o modelo de
 * gravar algo que o documento não diz.
 */
export function quoteProblem(body: string, quote: string, claim: string): "missing" | "short" | "number" | null {
  const q = plain(quote);
  if (q.length < MIN_QUOTE) return "short";
  if (!plain(body).includes(q)) return "missing";
  const seen = numbers(quote);
  return numbers(claim).every((n) => seen.some((s) => s.startsWith(n))) ? null : "number";
}
