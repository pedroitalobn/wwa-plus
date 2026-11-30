import { describe, expect, it } from "vitest";
import { compareCatalogs, findHardcodedTexts } from "./i18n-check.ts";

const texts = (src: string) => findHardcodedTexts("a.tsx", src).map((f) => [f.line, f.text]);

describe("findHardcodedTexts", () => {
  it("aponta texto entre tags com a linha", () => {
    expect(texts("export const A = () => (\n  <p>Olá</p>\n);")).toEqual([[2, "Olá"]]);
    expect(texts("<button>\n  Salvar agora\n</button>")).toEqual([[2, "Salvar agora"]]);
    expect(texts("<p>Olá, texto (com parênteses) = solto; ok</p>")).toEqual([
      [1, "Olá, texto (com parênteses) = solto; ok"],
    ]);
    expect(texts('<p className="x">Bem-vindo</p>')).toEqual([[1, "Bem-vindo"]]);
  });
  it.each(["title", "aria-label", "placeholder", "alt"])("aponta o atributo %s com texto", (attr) => {
    expect(texts(`<x ${attr}="Buscar" />`)).toEqual([[1, "Buscar"]]);
    expect(texts(`<x ${attr}={"Buscar"} />`)).toEqual([[1, "Buscar"]]);
  });
  it("aceita textos vindos do catálogo, números, pontuação e comentários", () => {
    expect(texts('<p>{t("status.titulo")}</p>')).toEqual([]);
    expect(texts('<x aria-label={t("a")} title={t("b")} />')).toEqual([]);
    expect(texts("<span>{count}</span><span> · </span><span>42</span>")).toEqual([]);
    expect(texts("{/* <p>Olá</p> */}")).toEqual([]);
  });
  it("não confunde comparações e genéricos com texto", () => {
    expect(texts("const ok = a > b && c < d;\nconst x: Array<string> = [];")).toEqual([]);
    expect(texts("const f = (a: number) => a < limite;\nif (x > 0) { y < z }")).toEqual([]);
    expect(texts("const m = new Map<string, Array<number>>();\nconst n = a < b ? c : d;")).toEqual([]);
    expect(texts("if (a) body = <Notice text={x} />;\nelse if (b) body = <Other />;")).toEqual([]);
    expect(texts("const v = (\n  <>\n    <A />\n  </>\n);\n\nreturn (\n  <section />\n);")).toEqual([]);
    expect(texts("{ok && <A />}{ok || <B />}")).toEqual([]);
  });
  it("pula linhas marcadas com i18n-ignore", () => {
    expect(texts("<code>pnpm dev</code> {/* i18n-ignore */}")).toEqual([]);
  });
});

describe("compareCatalogs", () => {
  it("aponta chave faltando, sobrando, vazia e formato diferente", () => {
    const findings = compareCatalogs("pt-BR", {
      "pt-BR": { a: "A", b: "B", c: { one: "1", other: "n" }, d: "D" },
      es: { a: "A", c: "c", d: "", z: "Z" },
    });
    expect(findings.map((f) => [f.locale, f.key, f.problem.split(" (")[0]])).toEqual([
      ["es", "b", "chave faltando"],
      ["es", "c", "formato diferente do pt-BR"],
      ["es", "d", "texto vazio"],
      ["es", "z", "chave que não existe no pt-BR"],
    ]);
  });
  it("aceita catálogos iguais em chaves e formatos", () => {
    expect(compareCatalogs("pt-BR", { "pt-BR": { a: "A" }, en: { a: "B" } })).toEqual([]);
  });
});
