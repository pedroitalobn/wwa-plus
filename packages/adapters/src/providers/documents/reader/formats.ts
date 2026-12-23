import { UnreadableFile } from "./problem.ts";
import { openZip } from "./zip.ts";

/** Cada formato vira texto com títulos `##` e uma linha por item, que é o que o Cérebro divide e cita. */
const NAMED: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  bull: "•",
  euro: "€",
  ordf: "ª",
  ordm: "º",
  deg: "°",
  copy: "©",
  reg: "®",
};
const LETTERS = "aeiouAEIOUnNcC";
const MARKS: Readonly<Record<string, string>> = {
  acute: "\u0301",
  grave: "\u0300",
  circ: "\u0302",
  tilde: "\u0303",
  uml: "\u0308",
  cedil: "\u0327",
};
export const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, body: string) => {
    if (body.startsWith("#")) {
      const code = /^#x/i.test(body) ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
    }
    const accent = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(body);
    if (accent?.[1] !== undefined && LETTERS.includes(accent[1]))
      return `${accent[1]}${MARKS[(accent[2] ?? "").toLowerCase()] ?? ""}`.normalize("NFC");
    return NAMED[body.toLowerCase()] ?? whole;
  });

/** UTF-8, UTF-16 com marca ou, se nada disso valer, Windows-1252 (o que o Excel em português ainda grava). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  if (bytes.includes(0)) throw new UnreadableFile("unsupported");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Uma linha por registro, com o nome da coluna em cada valor: o fato continua legível fora da tabela. */
export function rowsToText(rows: readonly (readonly string[])[]): string {
  const filled = rows.map((r) => r.map((c) => c.replace(/\s+/g, " ").trim())).filter((r) => r.some((c) => c !== ""));
  const [header, ...body] = filled;
  if (header === undefined) return "";
  // Cabeçalho é a primeira linha com mais de uma célula de texto e nenhuma vazia no meio.
  const labeled =
    body.length > 0 && header.filter((c) => c !== "").length > 1 && header.every((c) => !/^[\d.,%-]+$/.test(c));
  if (!labeled) return filled.map((r) => `- ${r.filter((c) => c !== "").join(" | ")}`).join("\n");
  return body
    .map((r) => `- ${r.flatMap((c, i) => (c === "" ? [] : [header[i] ? `${header[i]}: ${c}` : c])).join(" | ")}`)
    .join("\n");
}

export function csvToText(text: string): string {
  const first = text.slice(0, 5_000).split(/\r?\n/, 1)[0] ?? "";
  const delimiter =
    [";", "\t", ",", "|"].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\ufeff/, "");
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rowsToText(rows);
}

export function htmlToText(html: string): string {
  const body = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/<h[1-6]\b[^>]*>/gi, "\n\n## ")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/(td|th)\s*>/gi, " | ")
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<\/?(p|div|h[1-6]|ul|ol|table|tr|section|article|header|footer|main|blockquote|pre)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(body)
    .replace(/ ?\| *(?=\n|$)/g, "")
    .replace(/^[ \t]+/gm, "")
    .replace(/^## *$/gm, "");
}

type Zip = ReturnType<typeof openZip>;
/** Pedaços `<tag ...>…</tag>` sem aninhamento do mesmo nome, na ordem. */
const each = (xml: string, tag: string) => {
  const out: string[] = [];
  const open = new RegExp(`<${tag}(?=[\\s>/])[^>]*>`, "g");
  const close = `</${tag}>`;
  for (let m = open.exec(xml); m !== null; m = open.exec(xml)) {
    if (m[0].endsWith("/>")) {
      out.push(m[0]);
      continue;
    }
    const end = xml.indexOf(close, open.lastIndex);
    if (end < 0) break;
    out.push(xml.slice(m.index, end));
    open.lastIndex = end + close.length;
  }
  return out;
};
const attr = (xml: string, name: string) => new RegExp(`[\\s]${name}="([^"]*)"`).exec(xml.slice(0, 2_000))?.[1] ?? null;

function docxToText(zip: Zip): string {
  const xml = zip.text("word/document.xml");
  if (xml === null) throw new UnreadableFile("unsupported");
  const runText = (p: string) =>
    decodeEntities(
      [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)\b[^>]*>/g)]
        .map((m) => (m[1] !== undefined ? m[1] : m[2] === "tab" ? " " : "\n"))
        .join(""),
    );
  const paragraph = (p: string) => {
    const text = runText(p).trim();
    if (text === "") return "";
    const style = /<w:pStyle\s+w:val="([^"]*)"/.exec(p)?.[1] ?? "";
    if (/^(heading|t[ií]?tulo|title)/i.test(style) || /<w:outlineLvl\b/.test(p))
      return `\n## ${text.replace(/\n/g, " ")}\n`;
    return /<w:numPr\b/.test(p) ? `- ${text}` : `${text}\n`;
  };
  // Tabela dentro de tabela: a ordem das células se perde, o texto não.
  if (/<w:tbl>(?:(?!<\/w:tbl>)[\s\S])*<w:tbl>/.test(xml))
    return each(xml, "w:p").map(paragraph).filter(Boolean).join("\n");
  // Tabelas viram linhas; o resto, parágrafos na ordem do documento.
  const out: string[] = [];
  for (const [i, piece] of xml.split(/<w:tbl>|<\/w:tbl>/).entries()) {
    if (i % 2 === 0) out.push(...each(piece, "w:p").map(paragraph));
    else
      out.push(
        `${rowsToText(each(piece, "w:tr").map((r) => each(r, "w:tc").map((c) => each(c, "w:p").map(runText).join(" "))))}\n`,
      );
  }
  return out.filter((x) => x !== "").join("\n");
}

const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
function xlsxToText(zip: Zip): string {
  const workbook = zip.text("xl/workbook.xml");
  if (workbook === null) throw new UnreadableFile("unsupported");
  const inline = (xml: string) =>
    decodeEntities(
      [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join(""),
    );
  const shared = each(zip.text("xl/sharedStrings.xml") ?? "", "si").map(inline);
  const styles = zip.text("xl/styles.xml") ?? "";
  const custom = new Set(
    [...styles.matchAll(/<numFmt\s[^>]*>/g)]
      .filter((m) => /[dmy]/i.test((attr(m[0], "formatCode") ?? "").replace(/&quot;.*?&quot;|\[[^\]]*\]|\\./g, "")))
      .map((m) => Number(attr(m[0], "numFmtId"))),
  );
  const dates = each(each(styles, "cellXfs")[0] ?? "", "xf").map((x) => {
    const id = Number(attr(x, "numFmtId") ?? 0);
    return DATE_FORMATS.has(id) || custom.has(id);
  });
  const targets = new Map(
    [...(zip.text("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\s[^>]*>/g)].map((m) => [
      attr(m[0], "Id"),
      (attr(m[0], "Target") ?? "").replace(/^\/?(xl\/)?/, "xl/"),
    ]),
  );
  const out: string[] = [];
  for (const sheet of workbook.matchAll(/<sheet\s[^>]*>/g)) {
    const file = targets.get(attr(sheet[0], "r:id"));
    if (file === undefined || attr(sheet[0], "state") !== null) continue;
    const rows = each(zip.text(file) ?? "", "row").map((row) => {
      const cells: string[] = [];
      for (const c of each(row, "c")) {
        const letters = /^[A-Z]+/.exec(attr(c, "r") ?? "")?.[0] ?? "";
        const column =
          letters === "" ? cells.length : [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
        if (column > 200) continue;
        while (cells.length < column) cells.push("");
        const raw = /<v(?:\s[^>]*)?>([^<]*)/.exec(c)?.[1] ?? "";
        const type = attr(c, "t");
        cells[column] =
          type === "s"
            ? (shared[Number(raw)] ?? "")
            : type === "inlineStr"
              ? inline(c)
              : type === "b"
                ? raw === "1"
                  ? "sim"
                  : "não"
                : type === "e"
                  ? ""
                  : dates[Number(attr(c, "s") ?? -1)] === true && Number(raw) >= 1 && Number(raw) < 2_958_466
                    ? new Date((Number(raw) - 25_569) * 86_400_000).toISOString().slice(0, 10)
                    : decodeEntities(raw);
      }
      return cells;
    });
    const text = rowsToText(rows);
    if (text !== "") out.push(`## ${decodeEntities(attr(sheet[0], "name") ?? "")}\n${text}`);
  }
  return out.join("\n\n");
}

function pptxToText(zip: Zip): string {
  const slides = zip.names
    .flatMap((n) => {
      const number = /^ppt\/slides\/slide(\d+)\.xml$/.exec(n)?.[1];
      return number === undefined ? [] : [{ n, number: Number(number) }];
    })
    .sort((a, b) => a.number - b.number);
  if (slides.length === 0) throw new UnreadableFile("unsupported");
  return slides
    .map(({ n }) => {
      const lines = each(zip.text(n) ?? "", "a:p")
        .map((p) => decodeEntities([...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join("")).trim())
        .filter((l) => l !== "");
      const [title, ...rest] = lines;
      return title === undefined ? "" : `## ${title}\n${rest.map((l) => `- ${l}`).join("\n")}`;
    })
    .filter((s) => s !== "")
    .join("\n\n");
}

const startsWith = (bytes: Uint8Array, head: readonly number[]) => head.every((b, i) => bytes[i] === b);
const TEXT = new Set(["txt", "md", "markdown", "text", "log"]);

/** Tudo menos PDF; o tipo sai do conteúdo, e a extensão só decide entre os que são texto. `null`: é um PDF. */
export function toText(name: string, bytes: Uint8Array): string | null {
  const extension = /\.([a-z0-9]{1,10})$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  if (Buffer.from(bytes.subarray(0, 1024)).includes("%PDF-")) return null;
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const zip = openZip(bytes);
    if (zip.names.includes("word/document.xml")) return docxToText(zip);
    if (zip.names.includes("xl/workbook.xml")) return xlsxToText(zip);
    if (zip.names.includes("ppt/presentation.xml")) return pptxToText(zip);
    throw new UnreadableFile("unsupported");
  }
  // Pacote antigo da Microsoft: Office protegido por senha, ou .doc e .xls de antes de 2007.
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]))
    throw new UnreadableFile(
      Buffer.from(bytes).includes(Buffer.from("EncryptedPackage", "utf16le")) ? "protected" : "unsupported",
    );
  if (extension === "csv" || extension === "tsv") return csvToText(decodeText(bytes));
  if (extension === "html" || extension === "htm") return htmlToText(decodeText(bytes));
  if (TEXT.has(extension)) return decodeText(bytes);
  throw new UnreadableFile("unsupported");
}
