import { UnreadableDocument } from "@wwa/core";
import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { createDocumentReader } from "./index.ts";
import type { FileProblem } from "./problem.ts";

const reader = createDocumentReader();
const bytes = (text: string) => new TextEncoder().encode(text);
const read = (name: string, data: Uint8Array | string) =>
  reader.read({ name, bytes: typeof data === "string" ? bytes(data) : data });
const problemOf = async (name: string, data: Uint8Array | string, from = reader) => {
  try {
    await from.read({ name, bytes: typeof data === "string" ? bytes(data) : data });
    return "leu";
  } catch (error) {
    return error instanceof UnreadableDocument ? error.problem : String(error);
  }
};
const zip = async (files: Record<string, string>) => {
  const z = new JSZip();
  for (const [name, content] of Object.entries(files)) z.file(name, content);
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
};
const pdf = async (pages: readonly string[]) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pages) doc.addPage().drawText(text, { font, size: 12, x: 40, y: 700 });
  return doc.save();
};
const p = (text: string, props = "") => `<w:p>${props}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const cell = (text: string) => `<w:tc>${p(text)}</w:tc>`;

describe("leitor de arquivos do Cérebro", () => {
  it("PDF: uma seção por página, com acento", async () => {
    const text = await read("contrato.pdf", await pdf(["Prazo de entrega: 5 dias úteis", "", "Multa de 2%"]));
    expect(text).toBe("## Página 1\nPrazo de entrega: 5 dias úteis\n\n## Página 3\nMulta de 2%");
  });

  it("Word: títulos, listas, tabelas e texto apagado de fora", async () => {
    const doc = await zip({
      "word/document.xml": `<w:document><w:body>${p("Cliente: Loja &amp; Azul", '<w:pPr><w:pStyle w:val="Ttulo1"/></w:pPr>')}${p(
        "Paga por boleto",
        "<w:pPr><w:numPr/></w:pPr>",
      )}<w:p><w:del><w:r><w:delText>antigo</w:delText></w:r></w:del></w:p><w:p/><w:tbl><w:tr>${cell("Nome")}${cell("Prazo")}</w:tr><w:tr>${cell(
        "Azul",
      )}${cell("5 dias")}</w:tr></w:tbl>${p("Fim")}</w:body></w:document>`,
    });
    const text = await read("a.docx", doc);
    expect(text).toContain("- Paga por boleto");
    expect(text).toContain("- Nome: Azul | Prazo: 5 dias");
    expect(text).toContain("Fim");
    expect(text).not.toContain("antigo");
    expect(text).toContain("Cliente: Loja & Azul");
  });
  it("Word: estilo de título em português e em inglês vira seção", async () => {
    for (const style of ["Heading1", "Título2", "Titulo1", "Ttulo1"]) {
      const doc = await zip({
        "word/document.xml": `<w:document>${p("Regras", `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`)}</w:document>`,
      });
      expect(await read("a.docx", doc)).toContain("## Regras");
    }
  });

  it("Excel: cabeçalho em cada linha, data legível, aba oculta de fora", async () => {
    const sheet = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
    const book = await zip({
      "xl/workbook.xml": `<workbook><sheets><sheet name="Clientes" sheetId="1" r:id="rId1"/><sheet name="Oculta" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
      "xl/sharedStrings.xml": `<sst><si><t>Nome</t></si><si><t>Início</t></si><si><r><t>Loja </t></r><r><t>Azul</t></r></si><si><t>Valor</t></si></sst>`,
      "xl/styles.xml": `<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>`,
      "xl/worksheets/sheet1.xml": sheet(
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>3</v></c></row>` +
          `<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="1"><v>46023</v></c><c r="D2"><v>1250.5</v></c></row>`,
      ),
      "xl/worksheets/sheet2.xml": sheet(`<row><c t="inlineStr"><is><t>segredo</t></is></c></row>`),
    });
    expect(await read("a.xlsx", book)).toBe("## Clientes\n- Nome: Loja Azul | Início: 2026-01-01 | Valor: 1250.5");
  });

  it("PowerPoint, HTML, CSV e texto antigo", async () => {
    const deck = await zip({
      "ppt/presentation.xml": "<p/>",
      "ppt/slides/slide10.xml": "<a:p><a:r><a:t>Dez</a:t></a:r></a:p>",
      "ppt/slides/slide2.xml": "<a:p><a:r><a:t>Dois</a:t></a:r></a:p><a:p><a:r><a:t>ponto</a:t></a:r></a:p>",
    });
    expect(await read("a.pptx", deck)).toBe("## Dois\n- ponto\n\n## Dez\n");
    const html = await read(
      "a.html",
      "<head><title>x</title></head><script>roubar()</script><h2>Trocas</h2><ul><li>30&nbsp;dias</li></ul><p>V&aacute;lido</p>",
    );
    expect(html).toContain("## Trocas");
    expect(html).toContain("- 30 dias");
    expect(html).toContain("Válido");
    expect(html).not.toContain("roubar");
    expect(await read("a.csv", 'Nome;Obs\r\n"Loja; ""Azul""";boa\r\n')).toBe('- Nome: Loja; "Azul" | Obs: boa');
    expect(await read("a.txt", new Uint8Array([0x61, 0xe7, 0xe3, 0x6f]))).toBe("ação");
  });

  // Um caso por teste: cada arquivo abre num trabalhador próprio, e nove em série passavam do limite no Windows do CI.
  const ole = [0xd0, 0xcf, 0x11, 0xe0];
  it.each<[string, string, FileProblem, () => Promise<Uint8Array> | Uint8Array | string]>([
    ["PDF sem texto", "vazio.pdf", "empty", () => pdf([""])],
    ["texto em branco", "vazio.txt", "empty", () => "  \n"],
    ["PDF quebrado", "a.pdf", "broken", () => "%PDF-1.7 lixo"],
    ["Word quebrado", "a.docx", "broken", () => new Uint8Array([0x50, 0x4b, 3, 4, 9, 9])],
    ["programa", "a.exe", "unsupported", () => "MZ"],
    ["binário com nome de texto", "a.txt", "unsupported", () => new Uint8Array([1, 0, 2])],
    ["zip comum", "a.zip", "unsupported", () => zip({ "a.txt": "x" })],
    ["Word antigo", "a.doc", "unsupported", () => new Uint8Array(ole)],
    [
      "Word com senha",
      "a.docx",
      "protected",
      () => new Uint8Array([...ole, ...Buffer.from("EncryptedPackage", "utf16le")]),
    ],
  ])("diz por que não leu: %s", async (_case, name, problem, data) => {
    expect(await problemOf(name, await data())).toBe(problem);
  });

  it("bomba de zip e arquivo lento param sem derrubar o processo", async () => {
    const bomb = await zip({ "word/document.xml": "a".repeat(60_000_000) });
    expect(bomb.length).toBeLessThan(200_000);
    expect(await problemOf("a.docx", bomb)).toBe("too_large");
    expect(await problemOf("a.txt", "x", createDocumentReader({ timeoutMs: 1 }))).toBe("timeout");
    expect(await read("depois.txt", "ainda lê")).toBe("ainda lê");
  }, 30_000);
});
