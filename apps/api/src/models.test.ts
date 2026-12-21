import { ORPCError } from "@orpc/client";
import { APP_CATALOG, createModelGateway } from "@wwa/adapters";
import {
  createMemoryTenancyStore,
  createRunAccess,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_SEED,
  type HealthPort,
  type McpGateway,
  runOnce,
  type SecretBox,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const KEY = "sk-chave-de-teste-9876";
const box: SecretBox = {
  seal: async (v) => `v1.${Buffer.from(v).toString("base64url")}.x`,
  open: async (v) => Buffer.from(v.split(".")[1] ?? "", "base64url").toString(),
};
const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** API inteira em memória, com os fornecedores de verdade falando com um HTTP falso. */
function setup(options: { vault?: boolean } = {}) {
  const store = createMemoryTenancyStore(DEV_SEED);
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const reply = { text: "Olá! Posso ajudar." };
  const gateway = createModelGateway({
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers);
      requests.push({ url, body: init?.body == null ? {} : JSON.parse(String(init.body)) });
      if (headers.get("authorization") !== `Bearer ${KEY}`) return json({ error: {} }, 401);
      if (url.endsWith("/models")) return json({ data: [{ id: "gpt-6-luna" }, { id: "gpt-6.1-terra" }] });
      return json({
        id: "r",
        model: "gpt-6-luna-2026",
        status: "completed",
        output: [
          { type: "reasoning", id: "r1", summary: [], encrypted_content: "segredo-do-raciocinio" },
          { type: "message", role: "assistant", content: [{ type: "output_text", text: reply.text, annotations: [] }] },
        ],
        usage: { input_tokens: 1000, output_tokens: 100 },
      });
    }) as typeof fetch,
  });
  const mcp: McpGateway = {
    listTools: async () => ({ kind: "ok", tools: [] }),
    startAuthorization: async () => {
      throw new Error("sem OAuth");
    },
    finishAuthorization: async () => {
      throw new Error("sem OAuth");
    },
    callTool: async () => ({ kind: "error", message: "sem tools" }),
    refreshTokens: async () => null,
  };
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: {
      store,
      identities: { resolve: async (h) => ({ userId: h.get("x-wwa-dev-user") ?? "", via: "dev" }) },
      devIdentities: null,
    },
    apps: APP_CATALOG,
    mcp: { gateway: mcp, box, redirectUri: "http://app.test/connections/oauth" },
    ...(options.vault === false ? {} : { models: { gateway, box } }),
  });
  const client = (devUserId: string, workspaceId: string) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId, workspaceId, environment: "test" }),
    });
  const work = () =>
    runOnce({
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
      access: createRunAccess({ queue: store.runs, gateway, mcp, box }),
    });
  return {
    requests,
    reply,
    work,
    ana: client(DEV_IDS.ana, DEV_IDS.atendimento),
    bruno: client(DEV_IDS.bruno, DEV_IDS.suporte),
  };
}
const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("curadoria pela API (spec 131)", () => {
  it("conecta com a chave conferida, nunca a devolve, e o time passa a usar modelo de verdade", async () => {
    const { ana, bruno, work } = setup();
    const agent = await ana.agents.create({ name: "Atendente", instructions: "Seja breve." });
    expect(agent).toMatchObject({ model: "team/default", work: null, autonomy: "undoable" });
    const before = await ana.models.overview();
    expect(before.demo).toBe(true);
    expect(before.catalog.length).toBeGreaterThan(20);
    expect(before.agents[0]?.pick?.reasons).toEqual(["demo"]);

    expect(await codeOf(ana.models.connect({ vendor: "openai", key: "sk-chave-errada-1" }))).toBe("CONFLICT");
    expect(await codeOf(ana.models.connect({ vendor: "openai", key: "curta" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.models.connect({ vendor: "nenhum", key: KEY }))).toBe("NOT_FOUND");
    expect(await ana.models.connect({ vendor: "openai", key: KEY })).toEqual({ vendor: "openai", served: 2 });

    const after = await ana.models.overview();
    expect(JSON.stringify(after)).not.toContain(KEY);
    expect(after.vendors.find((v) => v.id === "openai")).toMatchObject({ connection: { keyHint: "9876" }, served: 2 });
    expect(after.agents[0]).toMatchObject({
      model: "team/default",
      pick: { id: "openai/gpt-6-luna", effort: "medium" },
    });
    expect((await bruno.models.overview()).demo).toBe(true);

    const run = await ana.runs.start({ agentId: agent.id, input: "Oi" });
    await work();
    const detail = await ana.runs.get({ id: run.id });
    expect(detail).toMatchObject({ status: "completed", output: "Olá! Posso ajudar.", spentMicros: 150 });
    expect(detail.events.find((e) => e.kind === "model_turn")?.data).toMatchObject({
      model: "gpt-6-luna-2026",
      effort: "medium",
    });
    expect(JSON.stringify(detail)).not.toContain("segredo-do-raciocinio");

    await ana.models.setDefaultTeam({ team: "quality" });
    expect((await ana.models.overview()).agents[0]?.pick?.id).toBe("openai/gpt-6.1-terra");
    expect((await ana.agents.setModel({ agentId: agent.id, model: "openai/gpt-6-luna" })).model).toBe(
      "openai/gpt-6-luna",
    );
    expect(await codeOf(ana.agents.setModel({ agentId: agent.id, model: "openai/inventado" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.models.setDefaultTeam({ team: "caro" as "quality" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.models.recommend({ area: "vendas", team: "x" as "quality" }))).toBe("BAD_REQUEST");
    await ana.models.disconnect({ vendor: "openai" });
    expect((await ana.models.overview()).demo).toBe(true);
    expect(await codeOf(ana.models.disconnect({ vendor: "" }))).toBe("BAD_REQUEST");
  });

  it("instalação sem cofre: a leitura funciona e conectar responde SERVICE_UNAVAILABLE", async () => {
    const { ana } = setup({ vault: false });
    expect(await ana.models.overview()).toMatchObject({ demo: true, vendors: [], catalog: [] });
    expect(await codeOf(ana.models.connect({ vendor: "openai", key: KEY }))).toBe("SERVICE_UNAVAILABLE");
  });
});

describe("criação pelo objetivo pela API (spec 138)", () => {
  const objective = "Responder dúvidas de clientes no WhatsApp sobre entrega e troca";
  it("rascunho com perguntas, apps e modelo recomendado; o teste só responde com modelo conectado", async () => {
    const { ana, reply } = setup();
    const draft = await ana.agents.draft({ objective, answers: {}, locale: "pt-BR" });
    expect(draft).toMatchObject({ area: "atendimento", work: "service", by: "guide", recommendation: { demo: true } });
    expect(draft.appIds).toContain("whatsapp");
    expect(draft.recommendation.best[0]?.entry.fits).toContain("service");
    const trial = { instructions: draft.instructions, model: "team/balanced", area: draft.area, work: draft.work };
    expect(await ana.agents.try({ ...trial, message: "Oi" })).toMatchObject({ reply: null, pick: null });

    await ana.models.connect({ vendor: "openai", key: KEY });
    expect(await ana.agents.try({ ...trial, message: "Oi" })).toMatchObject({
      reply: "Olá! Posso ajudar.",
      pick: { id: "openai/gpt-6-luna" },
      costUsd: 0.00015,
    });
    reply.text = "não é JSON";
    expect((await ana.agents.draft({ objective, answers: {}, locale: "es" })).by).toBe("guide");
    expect(await codeOf(ana.agents.draft({ objective: "oi", answers: {}, locale: "en" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.agents.try({ ...trial, message: " " }))).toBe("BAD_REQUEST");
  });

  it("apps do catálogo sem conta não trazem endereço; o agente recebe só conexão do próprio workspace", async () => {
    const { ana, bruno } = setup();
    const catalog = await ana.mcp.catalog();
    expect(catalog.find((a) => a.id === "whatsapp")?.url).toBeNull();
    expect(catalog.filter((a) => a.url !== null).length).toBeGreaterThan(15);
    const { connection } = await ana.mcp.connect({ name: "Notion", url: "https://mcp.notion.com/mcp" });
    const agent = await ana.agents.create({
      name: "Docs",
      instructions: "",
      autonomy: "ask",
      work: "documents",
      connectionIds: [connection.id],
    });
    expect((await ana.agents.list()).connections).toEqual([{ agentId: agent.id, connectionId: connection.id }]);
    await ana.agents.setConnections({ agentId: agent.id, connectionIds: [] });
    expect((await ana.agents.list()).connections).toEqual([]);
    expect(await codeOf(bruno.agents.create({ name: "X", instructions: "", connectionIds: [connection.id] }))).toBe(
      "BAD_REQUEST",
    );
    expect(await codeOf(bruno.agents.setConnections({ agentId: agent.id, connectionIds: [] }))).toBe("NOT_FOUND");
    expect(await codeOf(ana.agents.setConnections({ agentId: agent.id, connectionIds: ["x"] }))).toBe("BAD_REQUEST");
  });
});
