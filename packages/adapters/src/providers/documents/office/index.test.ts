import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { blocks, createOfficeExporter, sections } from "./index.ts";

const MD = `# Relatório: entregas

## Resumo
Na semana, 42 pedidos e 3 atrasos — prazo médio de 2 dias ≥ meta.

## Próximos passos
- Rever a transportadora.
- Acompanhar o **prazo**.`;
const doc = { title: "Relatório: entregas", kind: "relatorio" as const, markdown: MD, version: 2 };

describe("exportação para formatos de escritório (spec 121)", () => {
  it("lê o markdown em blocos e seções", () => {
    expect(blocks(MD).map((b) => b.kind)).toEqual(["h1", "h2", "p", "h2", "bullet", "bullet"]);
    expect(sections(MD).map((s) => [s.title, s.lines.length])).toEqual([
      ["Resumo", 1],
      ["Próximos passos", 2],
    ]);
  });
  it("PDF válido mesmo com caractere fora do WinAnsi", async () => {
    const bytes = await createOfficeExporter().pdf(doc);
    expect(Buffer.from(bytes.subarray(0, 4)).toString()).toBe("%PDF");
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
    expect(loaded.getTitle()).toBe("Relatório: entregas");
  });
  it("PPTX com a capa e um slide por seção", async () => {
    const bytes = await createOfficeExporter().pptx(doc);
    const zip = await JSZip.loadAsync(bytes);
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slides).toHaveLength(3);
    const second = await zip.file("ppt/slides/slide2.xml")?.async("string");
    expect(second).toContain("Resumo");
    expect(await zip.file("ppt/slides/slide3.xml")?.async("string")).toContain("Rever a transportadora.");
  });
});
