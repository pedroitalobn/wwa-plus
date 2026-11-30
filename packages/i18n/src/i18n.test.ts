import { describe, expect, it } from "vitest";
import { catalogs, createTranslator, formatDate, ptBR, resolveLocale, SUPPORTED_LOCALES } from "./index.ts";

describe("createTranslator", () => {
  it("traduz nos três idiomas", () => {
    expect(createTranslator("pt-BR")("status.titulo")).toBe("Status do *sistema*");
    expect(createTranslator("en")("status.titulo")).toBe("System *status*");
    expect(createTranslator("es")("status.titulo")).toBe("Estado del *sistema*");
  });
  it("interpola variáveis", () => {
    expect(createTranslator("pt-BR")("latencia.ms", { ms: 12 })).toBe("12 ms");
  });
  it("escolhe o plural pelo idioma", () => {
    const t = createTranslator("pt-BR");
    expect(t("status.dependencias", { count: 1 })).toBe("1 dependência");
    expect(t("status.dependencias", { count: 2 })).toBe("2 dependências");
  });
  it("mantém a variável quando ela não foi passada", () => {
    expect(createTranslator("en")("latencia.ms")).toBe("{ms} ms");
  });
});

describe("catálogos", () => {
  it("têm as mesmas chaves que o pt-BR", () => {
    const keys = Object.keys(ptBR).sort();
    for (const locale of SUPPORTED_LOCALES) expect(Object.keys(catalogs[locale]).sort()).toEqual(keys);
  });
});

describe("resolveLocale", () => {
  it("normaliza formatos de sistema e navegador", () => {
    expect(resolveLocale("pt_BR.UTF-8")).toBe("pt-BR");
    expect(resolveLocale("en-US")).toBe("en");
    expect(resolveLocale("es-ES")).toBe("es");
    expect(resolveLocale("fr-FR")).toBe("pt-BR");
    expect(resolveLocale(undefined)).toBe("pt-BR");
  });
});

describe("formatDate", () => {
  it("segue o locale", () => {
    const date = new Date(Date.UTC(2026, 10, 30, 12, 0, 0));
    const options: Intl.DateTimeFormatOptions = { dateStyle: "short", timeZone: "UTC" };
    expect(formatDate(date, "pt-BR", options)).toBe("30/11/2026");
    expect(formatDate(date, "en", options)).toBe("11/30/26");
  });
});
