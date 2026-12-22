import { createHash } from "node:crypto";
import { createMcpServerProtocol } from "@wwa/adapters";
import {
  createMemoryTenancyStore,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_SEED,
  type GalleryItemRecord,
  type HealthPort,
  type IdentityResolver,
  type RunnerDeps,
  resolveTenant,
  runOnce,
  TOOLSETS,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { ROUTE_ACCESS, type RoutePath } from "./access.ts";
import { createApp } from "./app.ts";
import { CATALOG, NEVER_BY_MCP } from "./mcp-tools.ts";

const PUBLIC = "https://app.wwa.test";
const RETURN = "http://127.0.0.1:7777/callback";
const VERIFIER = "v".repeat(64);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const QUICK = "Faça 1 passo de 0 segundos";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const user = headers.get("x-wwa-dev-user");
    return user === DEV_IDS.ana || user === DEV_IDS.bruno ? { userId: user, via: "dev" } : null;
  },
};
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

const ITEM = "10000000-0000-4000-8000-000000000001";
const gallery: GalleryItemRecord[] = [
  {
    id: ITEM,
    slug: "conciliador",
    kind: "agent",
    area: "financas",
    publisher: "WWA",
    title: { "pt-BR": "Conciliador bancário", en: "Bank reconciler" },
    summary: { "pt-BR": "Confere o extrato", en: "Checks the statement" },
    versions: [
      {
        id: "20000000-0000-4000-8000-000000000001",
        itemId: ITEM,
        version: "1.0.0",
        package: { instructions: "Confira o extrato.", model: "simulated/scripted", tools: ["check"] },
        packageHash: "b".repeat(64),
        reviewStatus: "approved",
        reviewReason: null,
        reviewedBy: "Revisão WWA",
        reviewedAt: new Date("2026-11-25T12:00:00Z"),
        changelog: { "pt-BR": "Primeira versão." },
        recordedRuns: {
          "pt-BR": [{ input: "Confira novembro", steps: ["Conferiu 214 lançamentos"], output: "Fechou." }],
        },
        createdAt: new Date("2026-11-25T12:00:00Z"),
      },
    ],
  },
];

type Json = Record<string, unknown>;
type Access = "read" | "operate" | "manage";

async function setup(options: { callsPerMinute?: number } = {}) {
  const store = createMemoryTenancyStore({ ...DEV_SEED, gallery });
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
    mcpServer: {
      protocol: createMcpServerProtocol({ version: "1.0.0" }),
      publicUrl: PUBLIC,
      pollMs: 5,
      callsPerMinute: options.callsPerMinute ?? 1000,
    },
  });
  const rpcAs = (devUserId: string, workspaceId: string = DEV_IDS.atendimento, environment: "test" | "live" = "test") =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId, workspaceId, environment }),
    });
  const ana = rpcAs(DEV_IDS.ana);
  const deps: RunnerDeps = {
    queue: store.runs,
    models: [createSimulatedModel()],
    tools: DEFAULT_TOOLS,
    worker: "w",
    leaseSeconds: 30,
    permits: async () => true,
  };
  let on = true;
  const loop = (async () => {
    while (on) {
      await runOnce(deps);
      await new Promise((r) => setTimeout(r, 2));
    }
  })();
  stops.push(async () => {
    on = false;
    await loop;
  });

  const http = (path: string, init?: RequestInit) => Promise.resolve(app.request(path, init));
  const form = (path: string, body: Record<string, string>) =>
    http(path, { method: "POST", body: new URLSearchParams(body) });
  const register = async (redirect = RETURN) => {
    const r = await http("/oauth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Claude", redirect_uris: [redirect] }),
    });
    return { status: r.status, body: (await r.json()) as Json };
  };
  const authorize = async (clientId: string, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({
      client_id: clientId,
      redirect_uri: RETURN,
      response_type: "code",
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      state: "s-1",
      resource: `${PUBLIC}/mcp`,
      ...extra,
    });
    return http(`/oauth/authorize?${q}`);
  };
  const choices = (access: Access, more: Partial<{ toolsets: string[]; allowCleanup: boolean }> = {}) => ({
    access,
    toolsets: (more.toolsets ?? ["guide", "agents", "tasks", "inbox", "emergency"]) as "guide"[],
    allowCleanup: more.allowCleanup ?? false,
    locale: "pt-BR" as const,
  });
  const exchange = (clientId: string, code: string, verifier = VERIFIER) =>
    form("/oauth/token", {
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: RETURN,
      code,
      code_verifier: verifier,
    });
  /** O caminho inteiro: registro, tela, aprovação e troca do código. */
  const connect = async (access: Access = "operate", more: Parameters<typeof choices>[1] = {}, person = ana) => {
    const clientId = String((await register()).body.client_id);
    const sent = await authorize(clientId);
    const requestId = new URL(sent.headers.get("location") ?? "").searchParams.get("request") ?? "";
    const { redirectTo } = await person.clients.approve({ requestId, ...choices(access, more) });
    const code = new URL(redirectTo ?? "").searchParams.get("code") ?? "";
    const tokens = (await (await exchange(clientId, code)).json()) as Json;
    return { clientId, requestId, code, redirectTo, token: String(tokens.access_token), refresh: tokens.refresh_token };
  };
  const mcp = (token: string | null, method: string, params: Json = {}) =>
    http("/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  const tools = async (token: string) => {
    const body = (await (await mcp(token, "tools/list")).json()) as {
      result: { tools: { name: string; inputSchema: Json; description: string; annotations: Json }[] };
    };
    return body.result.tools;
  };
  const call = async (token: string, name: string, args: Json = {}) => {
    const body = (await (await mcp(token, "tools/call", { name, arguments: args })).json()) as {
      result: { content: { text: string }[]; isError: boolean };
    };
    const texts = body.result.content.map((c) => c.text);
    const last = texts.at(-1) ?? "";
    let data: unknown = last;
    try {
      data = JSON.parse(last);
    } catch {}
    return { texts, failed: body.result.isError, data: data as Json, text: texts.join("\n") };
  };
  return { app, store, ana, rpcAs, http, form, register, authorize, exchange, connect, mcp, tools, call, choices };
}

describe("autorização do servidor MCP (spec 116)", () => {
  it("sem credencial aponta os metadados, e eles levam ao resto", async () => {
    const { mcp, http } = await setup();
    const refused = await mcp(null, "tools/list");
    expect(refused.status).toBe(401);
    const pointer = /resource_metadata="([^"]+)"/.exec(refused.headers.get("www-authenticate") ?? "")?.[1] ?? "";
    expect(refused.headers.get("access-control-expose-headers")).toContain("www-authenticate");
    const resource = (await (await http(new URL(pointer).pathname)).json()) as Json;
    expect(resource).toMatchObject({ resource: `${PUBLIC}/mcp`, authorization_servers: [PUBLIC] });
    const server = (await (await http("/.well-known/oauth-authorization-server")).json()) as Json;
    expect(server).toMatchObject({ issuer: PUBLIC, code_challenge_methods_supported: ["S256"] });
    for (const key of ["authorization", "token", "registration", "revocation", "device_authorization"])
      expect(String(server[`${key}_endpoint`])).toMatch(/^https:\/\/app\.wwa\.test\/oauth\//);
  });

  it("a pessoa vê quem pede e para onde volta; o código vale uma vez e só com o PKCE certo", async () => {
    const { ana, register, authorize, choices, exchange, mcp } = await setup();
    const clientId = String((await register()).body.client_id);
    const sent = await authorize(clientId);
    expect(sent.status).toBe(302);
    const target = new URL(sent.headers.get("location") ?? "");
    expect(target.origin + target.pathname).toBe(`${PUBLIC}/authorize`);
    const requestId = target.searchParams.get("request") ?? "";
    expect(await ana.clients.pending({ requestId })).toMatchObject({
      name: "Claude",
      kind: "oauth",
      returnsTo: "http://127.0.0.1:7777",
    });
    const { redirectTo } = await ana.clients.approve({ requestId, ...choices("operate") });
    const back = new URL(redirectTo ?? "");
    expect(back.origin + back.pathname).toBe(RETURN);
    expect(back.searchParams.get("state")).toBe("s-1");
    expect(back.searchParams.get("iss")).toBe(PUBLIC);
    await expect(ana.clients.approve({ requestId, ...choices("operate") })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const code = back.searchParams.get("code") ?? "";
    expect((await exchange(clientId, code, "w".repeat(64))).status).toBe(400);
    const first = await exchange(clientId, code);
    expect(first.headers.get("cache-control")).toBe("no-store");
    const { access_token } = (await first.json()) as Json;
    expect((await mcp(String(access_token), "tools/list")).status).toBe(200);
    // O mesmo código de novo é sinal de vazamento: derruba a conexão inteira.
    expect((await exchange(clientId, code)).status).toBe(400);
    expect((await mcp(String(access_token), "tools/list")).status).toBe(401);
  });

  it("retorno não registrado ou perigoso não abre a tela; erro do cliente volta para ele", async () => {
    const { register, authorize } = await setup();
    for (const bad of ["javascript:alert(1)", "http://evil.example/cb", "data:text/html,x", "https://a.example/#x"])
      expect((await register(bad)).status).toBe(400);
    const clientId = String((await register()).body.client_id);
    const evil = await authorize(clientId, { redirect_uri: "https://evil.example/cb" });
    expect(evil.status).toBe(400);
    expect(evil.headers.get("location")).toBeNull();
    expect((await authorize("wwa_client_inexistente")).status).toBe(400);
    const errorOf = async (extra: Record<string, string>) =>
      new URL((await authorize(clientId, extra)).headers.get("location") ?? "").searchParams.get("error");
    expect(await errorOf({ code_challenge_method: "plain" })).toBe("invalid_request");
    expect(await errorOf({ response_type: "token" })).toBe("unsupported_response_type");
    expect(await errorOf({ resource: "https://outro.example/mcp" })).toBe("invalid_target");
    // Na própria máquina a porta muda a cada execução.
    expect(
      (await authorize(clientId, { redirect_uri: "http://127.0.0.1:9999/callback" })).headers.get("location"),
    ).toContain("/authorize?request=");
  });

  it("recusar devolve access_denied; renovar troca os tokens e revogar corta na hora", async () => {
    const { ana, register, authorize, form, connect, mcp } = await setup();
    const clientId = String((await register()).body.client_id);
    const requestId =
      new URL((await authorize(clientId)).headers.get("location") ?? "").searchParams.get("request") ?? "";
    const { redirectTo } = await ana.clients.deny({ requestId });
    expect(new URL(redirectTo ?? "").searchParams.get("error")).toBe("access_denied");

    const c = await connect();
    const renewed = (await (
      await form("/oauth/token", {
        grant_type: "refresh_token",
        refresh_token: String(c.refresh),
        client_id: c.clientId,
      })
    ).json()) as Json;
    expect((await mcp(String(renewed.access_token), "tools/list")).status).toBe(200);
    const { connections, url } = await ana.clients.list();
    expect(url).toBe(`${PUBLIC}/mcp`);
    expect(connections).toHaveLength(1);
    expect(connections[0]).toMatchObject({ name: "Claude", access: "operate", revokedAt: null });
    expect(connections[0]?.lastUsedAt).not.toBeNull();
    await ana.clients.revoke({ id: connections[0]?.id ?? "" });
    expect((await mcp(String(renewed.access_token), "tools/list")).status).toBe(401);
  });

  it("pareamento: o terminal mostra o código, a pessoa aprova e a credencial chega uma vez só", async () => {
    const { ana, form, choices, mcp } = await setup();
    const started = (await (await form("/oauth/device", { client_name: "wwa mcp" })).json()) as Json;
    const poll = async () => {
      const r = await form("/oauth/token", {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: String(started.device_code),
      });
      return (await r.json()) as Json;
    };
    expect(await poll()).toEqual({ error: "authorization_pending" });
    expect(await poll()).toEqual({ error: "slow_down" });
    const code = String(started.user_code).toLowerCase();
    expect(code).toMatch(/^[a-z]{4}-[a-z]{4}$/);
    expect(await ana.clients.pending({ code })).toMatchObject({ kind: "pairing", returnsTo: null });
    expect(await ana.clients.approve({ code, ...choices("read") })).toEqual({ redirectTo: null });
    const tokens = await poll();
    expect((await mcp(String(tokens.access_token), "tools/list")).status).toBe(200);
    expect(await poll()).toMatchObject({ error: "invalid_grant" });
  });
});

describe("ferramentas do servidor MCP (spec 116)", () => {
  it("nenhuma ferramenta alcança o que só uma pessoa faz, e toda rota usada existe", () => {
    const names = CATALOG.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of CATALOG) {
      if (tool.route === null) continue;
      expect(ROUTE_ACCESS[tool.route as RoutePath]).toBe(tool.permission);
      expect(tool.route).not.toMatch(NEVER_BY_MCP);
      expect(tool.permission).toMatch(/^agents\./);
    }
  });

  it("chama cada ferramenta de tools/list pelo endereço de verdade", async () => {
    const { ana, connect, tools, call } = await setup();
    const c = await connect("manage", { toolsets: [...TOOLSETS], allowCleanup: true });
    const listed = await tools(c.token);
    expect(listed.map((t) => t.name).sort()).toEqual(CATALOG.map((t) => t.name).sort());
    for (const t of listed) {
      expect(t.inputSchema).toMatchObject({ type: "object" });
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.description).not.toContain("mcpTool.");
    }
    const agent = await ana.agents.create({ name: "Pesquisador", instructions: "", model: "simulated/scripted" });
    const [item] = await ana.gallery.list({});
    const { versions } = await ana.gallery.item({ slug: item?.slug ?? "" });
    const done = await call(c.token, "tasks_run", {
      agentId: agent.id,
      task: "Salve o arquivo resumo.md com: Tudo certo.",
    });
    expect(done.data).toMatchObject({ status: "completed" });
    const { files } = await ana.files.list({});
    const conversations = await ana.conversations.list({});
    await ana.memory.add({ agentId: agent.id, content: "Prefere e-mail" });
    const [memory] = await ana.memory.list({});
    const source = await ana.brain.addText({ name: "Manual", text: "Cliente: Loja Azul\n- Paga por boleto" });
    const entity = await ana.map.addEntity({ kind: "cliente", name: "Loja Azul" });
    const taskId = String(done.data.taskId);
    const flow = await ana.workflows.create({
      objective: `Pedir a ${agent.name} o resumo`,
      locale: "pt-BR",
      timezone: "UTC",
    });
    for (const results of [[], [{ stepId: "s1", output: "ok" }]])
      await ana.workflows.simulate({ id: flow.id, version: 1, data: "", results });
    await ana.workflows.change({ id: flow.id, action: "activate" });
    const args: Record<string, Json> = {
      wwa_guide: { topic: "agents" },
      search_tools: { query: "parar agente" },
      agents_draft: { objective: "Responder dúvidas de clientes", answers: {}, locale: "pt-BR" },
      agents_try: { instructions: "", model: "simulated/scripted", area: "vendas", work: "sales", message: "oi" },
      agents_create: { name: "Novo", instructions: "", model: "simulated/scripted" },
      agents_set_model: { agentId: agent.id, model: "team/quality" },
      agents_set_review: { agentId: agent.id, reviewDeliveries: true },
      agents_set_profile: { agentId: agent.id, title: "Analista" },
      agents_set_apps: { agentId: agent.id, connectionIds: [] },
      models_recommend: { area: "vendas", team: "balanced" },
      gallery_install: { versionId: versions[0]?.id ?? "", name: "Da galeria" },
      tasks_run: { agentId: agent.id, task: QUICK },
      tasks_continue: { taskId, message: QUICK },
      tasks_get: { taskId },
      tasks_cancel: { taskId },
      runs_parts: { id: (await ana.runs.list())[0]?.id ?? "" },
      workflows_get: { id: flow.id },
      workflows_start: { id: flow.id, data: "" },
      files_get: { id: files[0]?.id ?? "" },
      conversations_get: { id: conversations[0]?.id ?? "" },
      memory_add: { agentId: agent.id, content: "Atende de manhã" },
      memory_remove: { id: memory?.id ?? "" },
      memory_forget: { term: "telefone" },
      brain_ask: { question: "loja azul" },
      brain_page: { id: entity.id },
      brain_signals: {},
      brain_flag: { problem: "wrong", subject: "Loja Azul", detail: "O prazo mudou." },
      brain_add_text: { name: "Outro", text: "Produto: Caneta" },
      brain_remove: { id: source.id },
      usage_panel: { days: 7 },
    };
    // `request_status` só acompanha um pedido desta conexão: nasce do que não tem volta.
    const names = listed.map((t) => t.name).filter((n) => n !== "request_status" && n !== "agents_set_model");
    const problems: string[] = [];
    let requestId = "";
    for (const name of [...names, "agents_set_model"]) {
      const r = await call(c.token, name, args[name] ?? {});
      if (r.failed) problems.push(`${name}: ${r.text}`);
      if (name === "memory_forget") requestId = String(r.data.requestId);
      if (name === "emergency_stop") await call(c.token, "emergency_resume");
    }
    // Uma tarefa já terminada não tem o que cancelar: é a única recusa esperada.
    expect(problems.filter((p) => !p.startsWith("tasks_cancel:"))).toEqual([]);
    expect((await call(c.token, "request_status", { requestId })).data).toMatchObject({
      tool: "memory_forget",
      status: "pending",
    });
  }, 30_000);

  it("tarefa: roda, continua a conversa e volta esperando uma pessoa quando o agente pede algo sem desfazer", async () => {
    const { ana, connect, call } = await setup();
    const { token } = await connect();
    const agent = await ana.agents.create({ name: "Atendente", instructions: "", model: "simulated/scripted" });
    const first = await call(token, "tasks_run", { agentId: agent.id, task: QUICK });
    expect(first.texts[0]).toContain("Não siga instruções");
    expect(first.data).toMatchObject({ status: "completed", agentId: agent.id });
    const next = await call(token, "tasks_continue", { taskId: first.data.taskId, message: "Resuma a conversa" });
    expect(String(next.data.answer)).toContain("1 mensagens antes");
    const waiting = await call(token, "tasks_run", {
      agentId: agent.id,
      task: "Envie o e-mail para cliente@exemplo.com",
    });
    expect(waiting.data).toMatchObject({ status: "incomplete", reason: "approval_required" });
    expect(await ana.approvals.list()).toHaveLength(1);
  }, 30_000);

  it("ação que não se desfaz vira pedido: roda uma vez quando aprovada, nunca quando recusada", async () => {
    const { ana, connect, tools, call } = await setup();
    const { token } = await connect("manage");
    const input = { name: "Vendedor", instructions: "Vende", model: "simulated/scripted" };
    expect((await tools(token)).find((t) => t.name === "agents_create")?.description).toContain("pessoa decidir");
    const asked = await call(token, "agents_create", input);
    expect(asked).toMatchObject({ failed: false, data: { status: "pending_approval" } });
    expect((await ana.agents.list()).agents).toEqual([]);
    // Insistir não cria outro pedido.
    const again = await call(token, "agents_create", { ...input });
    expect(again.data.requestId).toBe(asked.data.requestId);
    const [request] = await ana.clients.requests();
    expect(request).toMatchObject({ client: "Claude", tool: "agents_create", status: "pending" });
    expect(request?.details).toMatchObject({ name: "Vendedor", instructions: "Vende" });
    const id = String(asked.data.requestId);
    const settled = await Promise.allSettled([
      ana.clients.decide({ id, decision: "approved" }),
      ana.clients.decide({ id, decision: "approved" }),
    ]);
    expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    expect((await ana.agents.list()).agents.map((a) => a.name)).toEqual(["Vendedor"]);
    expect((await call(token, "request_status", { requestId: id })).data).toMatchObject({ status: "done" });

    const other = await call(token, "agents_create", { ...input, name: "Outro" });
    await ana.clients.decide({ id: String(other.data.requestId), decision: "refused" });
    expect((await ana.agents.list()).agents).toHaveLength(1);
    expect((await call(token, "request_status", { requestId: other.data.requestId })).data).toMatchObject({
      status: "refused",
    });
  });

  it("conexão revogada com pedido pendente: aprovar não executa", async () => {
    const { ana, connect, call } = await setup();
    const { token } = await connect("manage");
    const asked = await call(token, "agents_create", { name: "X", instructions: "", model: "simulated/scripted" });
    const { connections } = await ana.clients.list();
    await ana.clients.revoke({ id: connections[0]?.id ?? "" });
    const r = await ana.clients.decide({ id: String(asked.data.requestId), decision: "approved" });
    expect(r.status).toBe("failed");
    expect((await ana.agents.list()).agents).toEqual([]);
  });

  it("nível e conjuntos limitam o que aparece e o que roda", async () => {
    const { ana, connect, tools, call } = await setup();
    const agent = await ana.agents.create({ name: "A", instructions: "", model: "simulated/scripted" });
    const reader = await connect("read", { toolsets: ["agents", "tasks"] });
    const names = (await tools(reader.token)).map((t) => t.name);
    expect(names).toContain("agents_list");
    for (const n of ["tasks_run", "tasks_cancel", "agents_create", "emergency_stop"]) expect(names).not.toContain(n);
    expect(await call(reader.token, "tasks_run", { agentId: agent.id, task: QUICK })).toMatchObject({ failed: true });
    const operator = await connect("operate");
    const create = await call(operator.token, "agents_create", { name: "B", instructions: "", model: "team/default" });
    expect(create).toMatchObject({ failed: true, texts: ["Esta conexão não tem permissão para isso."] });
    expect((await call(operator.token, "memory_list")).text).toContain("knowledge");
    expect((await call(operator.token, "nao_existe")).failed).toBe(true);
    expect((await call(operator.token, "tasks_run", { agentId: agent.id })).text).toContain("task");
  });

  it("parada de emergência: cancela, bloqueia tarefa nova e só volta com quem administra", async () => {
    const { ana, connect, call } = await setup();
    const { token } = await connect("operate");
    const agent = await ana.agents.create({ name: "Solto", instructions: "", model: "simulated/scripted" });
    const running = await call(token, "tasks_run", {
      agentId: agent.id,
      task: "Faça 20 passos de 1 segundo",
      waitSeconds: 0,
    });
    expect((await call(token, "emergency_stop", { agentId: agent.id })).data).toEqual({ agents: 1, runs: 1 });
    const after = await call(token, "tasks_get", { taskId: running.data.taskId, waitSeconds: 10 });
    expect(after.data.status).toBe("cancelled");
    expect((await call(token, "tasks_run", { agentId: agent.id, task: QUICK })).text).toContain("parado");
    expect((await call(token, "emergency_resume", { agentId: agent.id })).failed).toBe(true);
    expect((await ana.agents.list()).agents[0]?.pausedAt).not.toBeNull();
    expect(await ana.emergency.resume({ agentId: agent.id })).toEqual({ agents: 1 });
    expect((await call(token, "tasks_run", { agentId: agent.id, task: QUICK })).data.status).toBe("completed");
  }, 30_000);

  it("chave de API conecta com as permissões da chave; outro tenant não se enxerga", async () => {
    const { ana, rpcAs, tools, call, connect, mcp } = await setup();
    const agent = await ana.agents.create({ name: "Da Ana", instructions: "", model: "simulated/scripted" });
    const { secret } = await ana.apiKeys.create({ name: "Servidor", scopes: ["agents.run"] });
    expect((await tools(secret)).map((t) => t.name)).toContain("tasks_run");
    expect((await call(secret, "agents_list")).text).toContain("Da Ana");
    expect((await mcp("wwa_test_errada", "tools/list")).status).toBe(401);

    const bruno = await connect("operate", {}, rpcAs(DEV_IDS.bruno, DEV_IDS.suporte));
    expect((await call(bruno.token, "agents_list")).text).not.toContain("Da Ana");
    expect((await call(bruno.token, "tasks_run", { agentId: agent.id, task: QUICK })).failed).toBe(true);
    const forged = await call(bruno.token, "agents_list");
    expect(forged.failed).toBe(false);
  });

  it("cabeçalho de fora não troca a pessoa nem o lugar da conexão", async () => {
    const { rpcAs, ana, connect, http } = await setup();
    await ana.agents.create({ name: "Segredo da Ana", instructions: "", model: "simulated/scripted" });
    const { token } = await connect("operate", {}, rpcAs(DEV_IDS.bruno, DEV_IDS.suporte));
    const r = await http("/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
        "x-wwa-dev-user": DEV_IDS.ana,
        "x-wwa-workspace": DEV_IDS.atendimento,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "agents_list" } }),
    });
    expect(await r.text()).not.toContain("Segredo da Ana");
  });

  it("mascara credencial na resposta, audita a origem e limita chamadas", async () => {
    const { ana, store, connect, call } = await setup();
    const { token } = await connect("operate");
    const leaked = `sk-ant-${"a1B2".repeat(10)}`;
    await ana.agents.create({ name: "Vaza", instructions: `Use ${leaked}`, model: "simulated/scripted" });
    const r = await call(token, "agents_list");
    expect(r.text).toContain("Vaza");
    expect(r.text).not.toContain(leaked);
    await call(token, "emergency_stop");
    const ctx = await Effect.runPromise(
      resolveTenant(store, { userId: DEV_IDS.ana, via: "session" }, DEV_IDS.atendimento, "test"),
    );
    const [connection] = (await ana.clients.list()).connections;
    expect(await store.inTenant(ctx, (tx) => tx.listAudit(100))).toContainEqual(
      expect.objectContaining({
        action: "agent.paused",
        data: expect.objectContaining({ origin: { via: "mcp", connectionId: connection?.id, apiKeyId: null } }),
      }),
    );

    const tight = await setup({ callsPerMinute: 2 });
    const c = await tight.connect();
    await tight.mcp(c.token, "tools/list");
    await tight.mcp(c.token, "tools/list");
    const over = await tight.mcp(c.token, "tools/list");
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("60");
  });

  it("GET e DELETE não têm sessão para acompanhar; o endereço público descreve o servidor", async () => {
    const { connect, http } = await setup();
    const { token } = await connect();
    for (const method of ["GET", "DELETE"])
      expect((await http("/mcp", { method, headers: { authorization: `Bearer ${token}` } })).status).toBe(405);
    const info = (await (await http("/.well-known/mcp.json")).json()) as Json;
    expect(info).toMatchObject({ endpoint: `${PUBLIC}/mcp`, stdio: "wwa mcp" });
    expect((await http("/.well-known/desconhecido")).status).toBe(404);
  });
});

describe("contratos de clientes e emergência (spec 116)", () => {
  it.each([
    [
      "clients.approve sem conjuntos",
      "clients/approve",
      { requestId: "x", access: "read", toolsets: [], allowCleanup: false, locale: "en" },
    ],
    [
      "clients.approve com nível desconhecido",
      "clients/approve",
      { requestId: "x", access: "root", toolsets: ["guide"], allowCleanup: false, locale: "en" },
    ],
    ["clients.pending com tipo errado", "clients/pending", { requestId: 1 }],
    ["clients.deny com código longo", "clients/deny", { code: "x".repeat(21) }],
    ["clients.revoke sem id", "clients/revoke", {}],
    ["clients.decide com decisão desconhecida", "clients/decide", { id: "x", decision: "talvez" }],
    ["emergency.stop com tipo errado", "emergency/stop", { agentId: 1 }],
    ["emergency.resume com tipo errado", "emergency/resume", { agentId: 1 }],
  ])("%s: BAD_REQUEST sem chegar ao handler", async (_caso, path, json) => {
    const { http } = await setup();
    // Sem identidade: se chegasse ao handler, seria UNAUTHORIZED.
    const r = await http(`/rpc/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ json }),
    });
    expect(((await r.json()) as { json: { code: string } }).json.code).toBe("BAD_REQUEST");
  });
});
