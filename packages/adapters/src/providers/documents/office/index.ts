import type { DocumentExporter, ExportDocument } from "@wwa/core";
import { PDFDocument, type PDFFont, rgb, StandardFonts } from "pdf-lib";
import pptxModule from "pptxgenjs";

/**
 * Exportação dos artefatos de tipo para formatos de escritório (spec 121): PDF com `pdf-lib` (MIT) e PPTX com `pptxgenjs` (MIT). O tipo
 * cuida do visual (cores Papel do design system, títulos, listas); o conteúdo é o markdown simples que o agente escreveu.
 */
type Block = { kind: "h1" | "h2" | "bullet" | "p"; text: string };

const inline = (text: string) =>
  text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");

export function blocks(markdown: string): Block[] {
  const out: Block[] = [];
  for (const raw of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    if (line.startsWith("# ")) out.push({ kind: "h1", text: inline(line.slice(2).trim()) });
    else if (line.startsWith("## ")) out.push({ kind: "h2", text: inline(line.slice(3).trim()) });
    else if (/^[-*]\s+/.test(line)) out.push({ kind: "bullet", text: inline(line.replace(/^[-*]\s+/, "")) });
    else out.push({ kind: "p", text: inline(line) });
  }
  return out;
}

/** Seções para a apresentação: cada `##` vira um slide com o que vem embaixo. */
export function sections(markdown: string) {
  const list: { title: string; lines: Block[] }[] = [];
  for (const b of blocks(markdown)) {
    if (b.kind === "h1") continue;
    if (b.kind === "h2") list.push({ title: b.text, lines: [] });
    else if (list.length === 0) list.push({ title: "", lines: [b] });
    else list.at(-1)?.lines.push(b);
  }
  return list;
}

// Os tipos do pacote veem o padrão (CommonJS) como o módulo; em ESM o padrão já é a classe. Funciona nos dois.
const PptxGenJS = ((pptxModule as unknown as { default?: unknown }).default ?? pptxModule) as typeof pptxModule.default;

const INK = rgb(0x12 / 255, 0x0a / 255, 0x2a / 255);
const MUTED = rgb(0x5d / 255, 0x58 / 255, 0x70 / 255);
const ACCENT = rgb(0x5b / 255, 0x2b / 255, 0xd9 / 255);

/** As fontes padrão do PDF usam WinAnsi: o que não cabe vira "?" em vez de quebrar a exportação. */
function safe(font: PDFFont, text: string) {
  let out = "";
  for (const ch of text) {
    try {
      font.widthOfTextAtSize(ch, 10);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

function wrap(font: PDFFont, text: string, size: number, width: number) {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/)) {
    const next = current === "" ? word : `${current} ${word}`;
    if (font.widthOfTextAtSize(next, size) > width && current !== "") {
      lines.push(current);
      current = word;
    } else current = next;
  }
  if (current !== "") lines.push(current);
  return lines;
}

async function pdf(doc: ExportDocument): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setTitle(doc.title);
  out.setProducer("WWA+");
  const regular = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const [W, H, M] = [595.28, 841.89, 56];
  let page = out.addPage([W, H]);
  let y = H - M;
  const pages = [page];
  const ensure = (needed: number) => {
    if (y - needed < M + 24) {
      page = out.addPage([W, H]);
      pages.push(page);
      y = H - M;
    }
  };
  const write = (
    text: string,
    opts: { font: PDFFont; size: number; color: ReturnType<typeof rgb>; indent?: number; gap: number },
  ) => {
    const indent = opts.indent ?? 0;
    for (const line of wrap(opts.font, safe(opts.font, text), opts.size, W - 2 * M - indent)) {
      ensure(opts.size * 1.4);
      page.drawText(line, { x: M + indent, y: y - opts.size, size: opts.size, font: opts.font, color: opts.color });
      y -= opts.size * 1.4;
    }
    y -= opts.gap;
  };
  const list = blocks(doc.markdown);
  if (list[0]?.kind !== "h1") write(doc.title, { font: bold, size: 22, color: INK, gap: 10 });
  for (const b of list) {
    if (b.kind === "h1") write(b.text, { font: bold, size: 22, color: INK, gap: 10 });
    else if (b.kind === "h2") {
      y -= 6;
      write(b.text, { font: bold, size: 14, color: ACCENT, gap: 4 });
    } else if (b.kind === "bullet") {
      ensure(16);
      page.drawText("•", { x: M + 4, y: y - 11, size: 11, font: regular, color: ACCENT });
      write(b.text, { font: regular, size: 11, color: INK, indent: 16, gap: 3 });
    } else write(b.text, { font: regular, size: 11, color: INK, gap: 6 });
  }
  pages.forEach((p, i) => {
    p.drawText(safe(regular, `WWA+ · ${doc.title} · versão ${doc.version} · página ${i + 1} de ${pages.length}`), {
      x: M,
      y: 28,
      size: 8,
      font: regular,
      color: MUTED,
    });
  });
  return out.save();
}

async function pptx(doc: ExportDocument): Promise<Uint8Array> {
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_16x9";
  deck.title = doc.title;
  deck.company = "WWA+";
  const background = { color: "F4F1EA" };
  const cover = deck.addSlide();
  cover.background = background;
  cover.addText(doc.title, {
    x: 0.6,
    y: 2.0,
    w: 8.8,
    h: 1.2,
    fontFace: "Helvetica",
    fontSize: 34,
    bold: true,
    color: "120A2A",
  });
  cover.addText(`Versão ${doc.version}`, {
    x: 0.6,
    y: 3.2,
    w: 8.8,
    h: 0.5,
    fontFace: "Helvetica",
    fontSize: 14,
    color: "5B2BD9",
  });
  for (const s of sections(doc.markdown)) {
    const slide = deck.addSlide();
    slide.background = background;
    if (s.title !== "") {
      slide.addText(s.title, {
        x: 0.6,
        y: 0.4,
        w: 8.8,
        h: 0.8,
        fontFace: "Helvetica",
        fontSize: 26,
        bold: true,
        color: "5B2BD9",
      });
    }
    const body = s.lines.map((l) => ({
      text: l.text,
      options: l.kind === "bullet" ? { bullet: true, breakLine: true } : { breakLine: true },
    }));
    if (body.length > 0) {
      slide.addText(body, {
        x: 0.6,
        y: 1.4,
        w: 8.8,
        h: 3.8,
        fontFace: "Helvetica",
        fontSize: 18,
        color: "120A2A",
        valign: "top",
      });
    }
  }
  const buffer = (await deck.write({ outputType: "nodebuffer" })) as Buffer;
  return new Uint8Array(buffer);
}

export function createOfficeExporter(): DocumentExporter {
  return { pdf, pptx };
}
