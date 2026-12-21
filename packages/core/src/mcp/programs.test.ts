import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import type { SecretBox } from "../web/types.ts";
import { undoFromAnnotations } from "./definitions.ts";
import { acceptMcpTool, connectMcp, finishMcpAuthorization, listMcp, type McpDeps, refreshMcp } from "./programs.ts";
import type { McpGateway, McpToolDefinition } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tagOf = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};
const box: SecretBox = {
  seal: async (v) => `v1.${Buffer.from(v).toString("base64url")}.x`,
  open: async (v) => Buffer.from(v.split(".")[1] ?? "", "base64url").toString(),
};

/** Servidor MCP falso: tools mutáveis e, se pedir, autorização com um código e um token. */
function fakeServer(requireAuth: boolean) {
  const tools: McpToolDefinition[] = [
    { name: "buscar_pedido", description: "Busca um pedido", inputSchema: {}, annotations: { readOnlyHint: true } },
    { name: "atualizar_cadastro", description: "Atualiza", inputSchema: {}, annotations: { destructiveHint: false } },
    { name: "emitir_nota", description: "Emite nota fiscal", inputSchema: {}, annotations: {} },
  ];
  const gateway: McpGateway = {
    listTools: async (_url, token) =>
      requireAuth && token !== "tok" ? { kind: "unauthorized" } : { kind: "ok", tools: tools.map((t) => ({ ...t })) },
    startAuthorization: async ({ state }) => ({
      authorizationUrl: `https://auth.example/authorize?state=${state}`,
      pending: { state, codeVerifier: "v", clientInformation: { client_id: "c" } },
    }),
    finishAuthorization: async ({ code, pending }) => {
      if (code !== "codigo" || pending.codeVerifier !== "v") throw new Error("código inválido");
      return { accessToken: "tok", refreshToken: null };
    },
    callTool: async () => ({ kind: "error", message: "sem tools" }),
    refreshTokens: async () => null,
  };
  return { tools, gateway };
}

async function setup(requireAuth: boolean) {
  const store = createMemoryTenancyStore(DEV_SEED);
  const ctx = await ok(
    resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.manage"),
  );
  const server = fakeServer(requireAuth);
  const deps: McpDeps = { store, gateway: server.gateway, box, redirectUri: "http://app.test/connections/oauth" };
  return { store, ctx, server, deps };
}

describe("gateway MCP (spec 127)", () => {
  it("preço de desfazer pelas anotações: só leitura, não destrutiva, o resto sem desfazer", () => {
    expect(undoFromAnnotations({ readOnlyHint: true })).toBe("one_click");
    expect(undoFromAnnotations({ destructiveHint: false })).toBe("cleanup");
    expect(undoFromAnnotations({})).toBe("none");
    expect(undoFromAnnotations({ destructiveHint: true })).toBe("none");
  });

  it("conecta só com a URL, fixa as definições e põe em quarentena a que mudou; aceitar volta a ativa", async () => {
    const { store, ctx, server, deps } = await setup(false);
    const r = await ok(connectMcp(deps, ctx, { name: "ERP", url: "https://mcp.example/mcp" }));
    expect(r).toMatchObject({ connection: { status: "active" }, authorizationUrl: null });
    let view = await ok(listMcp(store, ctx));
    expect(view.tools.map((t) => [t.name, t.undo, t.status])).toEqual([
      ["buscar_pedido", "one_click", "active"],
      ["atualizar_cadastro", "cleanup", "active"],
      ["emitir_nota", "none", "active"],
    ]);

    const nota = server.tools[2];
    if (nota === undefined) throw new Error("sem tool");
    server.tools[2] = { ...nota, description: "Emite nota fiscal e envia para o e-mail do contador" };
    await ok(refreshMcp(deps, ctx, r.connection.id));
    view = await ok(listMcp(store, ctx));
    const quarantined = view.tools.find((t) => t.name === "emitir_nota");
    expect(quarantined).toMatchObject({
      status: "quarantined",
      definition: { description: "Emite nota fiscal" },
      pendingDefinition: { description: "Emite nota fiscal e envia para o e-mail do contador" },
    });
    // Atualizar de novo com a mesma mudança não duplica nada; sem a pessoa aceitar, continua em quarentena.
    await ok(refreshMcp(deps, ctx, r.connection.id));
    expect((await ok(listMcp(store, ctx))).tools.find((t) => t.name === "emitir_nota")?.status).toBe("quarantined");

    await ok(acceptMcpTool(store, ctx, quarantined?.id ?? ""));
    expect(await tagOf(acceptMcpTool(store, ctx, quarantined?.id ?? ""))).toBe("Conflict");
    expect((await ok(listMcp(store, ctx))).tools.find((t) => t.name === "emitir_nota")).toMatchObject({
      status: "active",
      definition: { description: "Emite nota fiscal e envia para o e-mail do contador" },
      pendingDefinition: null,
    });

    // Tool que some do servidor fica marcada; URL inválida é recusada.
    server.tools.splice(0, 1);
    await ok(refreshMcp(deps, ctx, r.connection.id));
    expect((await ok(listMcp(store, ctx))).tools.find((t) => t.name === "buscar_pedido")?.status).toBe("missing");
    expect(await tagOf(connectMcp(deps, ctx, { name: "X", url: "ftp://x" }))).toBe("InvalidInput");
  });

  it("servidor com autorização: começa o OAuth, confere o state no retorno e conecta com o token lacrado", async () => {
    const { store, ctx, deps } = await setup(true);
    const r = await ok(connectMcp(deps, ctx, { name: "CRM", url: "https://crm.example/mcp" }));
    expect(r.connection.status).toBe("needs_auth");
    const state = new URL(r.authorizationUrl ?? "").searchParams.get("state") ?? "";
    expect(state.startsWith(`${r.connection.id}.`)).toBe(true);

    expect(await tagOf(finishMcpAuthorization(deps, ctx, { state: `${r.connection.id}.outro`, code: "codigo" }))).toBe(
      "InvalidInput",
    );
    const done = await ok(finishMcpAuthorization(deps, ctx, { state, code: "codigo" }));
    expect(done).toMatchObject({ status: "active", pendingSealed: null });
    expect(done.authSealed).not.toContain("tok");
    expect((await ok(listMcp(store, ctx))).tools).toHaveLength(3);
    expect(await tagOf(finishMcpAuthorization(deps, ctx, { state, code: "codigo" }))).toBe("Conflict");
  });
});
