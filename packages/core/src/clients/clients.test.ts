import { describe, expect, it } from "vitest";
import { maskSecrets } from "./guard.ts";
import { cleanName, isRedirectUri, pkceChallenge } from "./programs.ts";

describe("endereço de retorno (spec 116)", () => {
  it.each([
    "https://claude.ai/api/cb",
    "http://127.0.0.1:1234/cb",
    "http://localhost/cb",
    "http://[::1]:9/cb",
    "cursor://anysphere/cb",
  ])("aceita %s", (uri) => expect(isRedirectUri(uri)).toBe(true));
  it.each([
    "http://exemplo.com/cb",
    "javascript:alert(1)",
    "javascript://x/%0aalert(1)",
    "data:text/html,x",
    "file:///etc/passwd",
    "https://a.com/cb#frag",
    "https://user:pw@a.com/cb",
    "http://localhost.evil.com/cb",
    "sem-esquema",
  ])("recusa %s", (uri) => expect(isRedirectUri(uri)).toBe(false));
});

describe("PKCE e nomes", () => {
  it("bate com o exemplo da RFC 7636", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
  it("o nome vira uma linha sem caracteres que enganam", () => {
    expect(cleanName("Claude\n\u202Eedualc  App", "MCP")).toBe("Claude edualc App");
    expect(cleanName("\u200B", "MCP")).toBe("MCP");
    expect(cleanName("x".repeat(200), "MCP")).toHaveLength(80);
  });
});

describe("máscara de credenciais", () => {
  it.each([
    `sk-ant-${"a1B2".repeat(10)}`,
    `wwa_live_${"a1B2".repeat(10)}`,
    `wwa_at_${"a1B2".repeat(11)}`,
    `Bearer ${"a1B2".repeat(10)}`,
  ])("esconde %s", (secret) => {
    const out = maskSecrets(`antes ${secret} depois`);
    expect(out).toMatch(/^antes .* depois$/);
    expect(out).not.toContain("a1B2a1B2a1B2a1B2");
  });
  it("não mexe em texto comum, ids e datas", () => {
    const text = "Pedido 2391, id 00000000-0000-4000-8000-00000000aaaa em 2026-12-21T10:00:00.000Z, R$ 48,2 mil";
    expect(maskSecrets(text)).toBe(text);
  });
});
