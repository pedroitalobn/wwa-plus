import { describe, expect, it } from "vitest";
import { DEFAULT_ENV, hasDisplay, nodeIsSupported, parseEnv, serializeEnv, withGeneratedSecrets } from "./env.ts";

describe("env", () => {
  it("serializa e lê de volta os padrões", () => {
    expect(parseEnv(serializeEnv(DEFAULT_ENV))).toEqual(DEFAULT_ENV);
  });
  it("ignora comentários e linhas vazias e tira aspas", () => {
    expect(parseEnv('# x\n\nA=1\nB="dois"\n')).toEqual({ A: "1", B: "dois" });
  });
});

describe("hasDisplay", () => {
  it("considera macOS e Windows com tela e Linux só com DISPLAY ou WAYLAND_DISPLAY", () => {
    expect(hasDisplay("darwin", {})).toBe(true);
    expect(hasDisplay("win32", {})).toBe(true);
    expect(hasDisplay("linux", {})).toBe(false);
    expect(hasDisplay("linux", { DISPLAY: ":0" })).toBe(true);
  });
});

describe("nodeIsSupported", () => {
  it("compara a versão mínima", () => {
    expect(nodeIsSupported("v22.18.0")).toBe(true);
    expect(nodeIsSupported("v22.17.1")).toBe(false);
    expect(nodeIsSupported("v24.1.0")).toBe(true);
  });
});

describe("withGeneratedSecrets", () => {
  it("acrescenta só os segredos que faltam e não mexe no resto", () => {
    const first = withGeneratedSecrets("A=1\n", (key) => `gerado-${key}`);
    expect(first.added).toEqual(["WWA_SCRAPER_TOKEN", "WWA_SECRETS_KEY", "WWA_AUTH_SECRET"]);
    expect(parseEnv(first.text)).toEqual({
      A: "1",
      WWA_SCRAPER_TOKEN: "gerado-WWA_SCRAPER_TOKEN",
      WWA_SECRETS_KEY: "gerado-WWA_SECRETS_KEY",
      WWA_AUTH_SECRET: "gerado-WWA_AUTH_SECRET",
    });
    expect(withGeneratedSecrets(first.text, () => "outro")).toEqual({ text: first.text, added: [] });
  });
  it("o .env padrão não traz segredos fixos", () => {
    expect(Object.keys(DEFAULT_ENV)).not.toContain("WWA_SECRETS_KEY");
    expect(Object.keys(DEFAULT_ENV)).not.toContain("WWA_SCRAPER_TOKEN");
    expect(Object.keys(DEFAULT_ENV)).not.toContain("WWA_AUTH_SECRET");
  });
});
