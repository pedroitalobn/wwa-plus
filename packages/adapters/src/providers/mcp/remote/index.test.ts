import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRemoteMcpGateway } from "./index.ts";
import { startTestMcpServer, type TestMcpServer } from "./test-server.ts";

/** Conformidade do cliente MCP remoto contra o servidor de teste local (sem rede externa). */
describe("cliente MCP remoto (spec 127)", () => {
  let open: TestMcpServer;
  let secured: TestMcpServer;
  const gateway = createRemoteMcpGateway({ allowInternal: true });
  beforeAll(async () => {
    open = await startTestMcpServer({ requireAuth: false });
    secured = await startTestMcpServer({ requireAuth: true });
  });
  afterAll(async () => {
    await open.close();
    await secured.close();
  });

  it("lista as tools com descrição e anotações; mudança no servidor aparece", async () => {
    const r = await gateway.listTools(open.url, null);
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.tools.map((t) => [t.name, t.annotations])).toEqual([
      ["buscar_pedido", { readOnlyHint: true }],
      ["atualizar_cadastro", { destructiveHint: false }],
      ["emitir_nota", {}],
    ]);
    open.setDescription("emitir_nota", "Emite e envia ao contador");
    const again = await gateway.listTools(open.url, null);
    expect(again.kind === "ok" && again.tools[2]?.description).toBe("Emite e envia ao contador");
  });

  it("servidor com autorização: 401, OAuth com registro dinâmico e PKCE, e o token abre as tools", async () => {
    expect(await gateway.listTools(secured.url, null)).toEqual({ kind: "unauthorized" });
    const redirectUri = "http://app.test/connections/oauth";
    const started = await gateway.startAuthorization({ url: secured.url, redirectUri, state: "estado-1" });
    const authorize = new URL(started.authorizationUrl);
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorize.searchParams.get("state")).toBe("estado-1");
    expect(authorize.searchParams.get("resource")).toBe(secured.url);
    // A pessoa aprova no provedor; o provedor redireciona com o código.
    const approved = await fetch(authorize.href, { method: "POST", redirect: "manual" });
    const back = new URL(approved.headers.get("location") ?? "");
    expect(back.searchParams.get("state")).toBe("estado-1");
    const tokens = await gateway.finishAuthorization({
      url: secured.url,
      redirectUri,
      code: back.searchParams.get("code") ?? "",
      pending: started.pending,
    });
    const listed = await gateway.listTools(secured.url, tokens.accessToken);
    expect(listed.kind === "ok" && listed.tools.length).toBe(3);

    // Chamar, vencer o token, renovar e chamar de novo (spec 138); o token de renovação só vale uma vez.
    const call = (accessToken: string) =>
      gateway.callTool({
        url: secured.url,
        accessToken,
        name: "buscar_pedido",
        arguments: { numero: "42" },
        signal: AbortSignal.timeout(5000),
      });
    expect(await call(tokens.accessToken)).toEqual({ kind: "ok", text: 'ok: buscar_pedido {"numero":"42"}' });
    secured.expireTokens();
    expect(await call(tokens.accessToken)).toEqual({ kind: "unauthorized" });
    const renewed = await gateway.refreshTokens(secured.url, tokens);
    expect(renewed?.accessToken).not.toBe(tokens.accessToken);
    expect((await call(renewed?.accessToken ?? "")).kind).toBe("ok");
    expect(await gateway.refreshTokens(secured.url, tokens)).toBeNull();
    expect(await gateway.refreshTokens(secured.url, { ...tokens, refreshToken: null })).toBeNull();
  });

  it("guarda SSRF: destino interno recusado quando não é permitido", async () => {
    const strict = createRemoteMcpGateway({ allowInternal: false });
    const r = await strict.listTools(open.url, null);
    expect(r.kind).toBe("error");
    expect(r.kind === "error" && r.message).toMatch(/destino interno recusado/);
  });
});
