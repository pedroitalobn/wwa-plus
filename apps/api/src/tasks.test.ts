import { runConformance } from "@wwa/conformance";
import {
  createMemoryTenancyStore,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  type RunnerDeps,
  runOnce,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import type { TaskApiOptions } from "./tasks.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) =>
    headers.get("x-wwa-dev-user") === DEV_IDS.ana ? { userId: DEV_IDS.ana, via: "dev" } : null,
};
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

type Json = Record<string, unknown>;
const QUICK = "Faça 1 passo de 0 segundos";

async function setup(options: { worker?: boolean; tasks?: TaskApiOptions } = {}) {
  const store = createMemoryTenancyStore(DEV_SEED);
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
    tasks: { pollMs: 5, heartbeatMs: 20, ...options.tasks },
  });
  const rpc = createWwaClient({
    baseUrl: "http://api.test",
    fetch: (r) => Promise.resolve(app.fetch(r)),
    selection: () => ({ devUserId: DEV_IDS.ana, workspaceId: DEV_IDS.atendimento, environment: "test" }),
  });
  const agent = await rpc.agents.create({ name: "Pesquisador", instructions: "", model: "simulated/scripted" });
  const { key, secret } = await rpc.apiKeys.create({ name: "Tarefas", scopes: ["agents.run"] });
  const deps: RunnerDeps = {
    queue: store.runs,
    models: [createSimulatedModel()],
    tools: DEFAULT_TOOLS,
    worker: "w",
    leaseSeconds: 30,
    permits: async () => true,
  };
  if (options.worker !== false) {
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
  }
  const call = (method: string, path: string, body?: unknown, bearer = secret) =>
    Promise.resolve(
      app.request(`/v1${path}`, {
        method,
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const send = async (body: Json) =>
    (await (await call("POST", "/responses", { metadata: { agent_id: agent.id }, ...body })).json()) as Json;
  return { app, rpc, agent, key, secret, call, send, store };
}

describe("API de tarefas /v1/responses (spec 107)", () => {
  it("passa na suíte de conformidade", async () => {
    const { app, secret, agent } = await setup();
    const results = await runConformance({
      baseUrl: "http://api.test/v1",
      key: secret,
      agentId: agent.id,
      fetch: async (input, init) => app.request(String(input), init),
      prompt: "Faça 2 passos de 0 segundos",
      longPrompt: "Faça 20 passos de 1 segundo",
    });
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(results.length).toBeGreaterThan(9);
  });

  it("sem agents.run na chave: 403; chave de outro ambiente não vê a tarefa", async () => {
    const { rpc, app, call, send } = await setup();
    const { secret: reader } = await rpc.apiKeys.create({ name: "Leitura", scopes: ["notes.read"] });
    expect((await call("GET", "/agents", undefined, reader)).status).toBe(403);
    const done = await send({ input: QUICK });
    const live = createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId: DEV_IDS.ana, workspaceId: DEV_IDS.atendimento, environment: "live" }),
    });
    const { secret: other } = await live.apiKeys.create({ name: "Live", scopes: ["agents.run"] });
    expect((await call("GET", `/responses/${String(done.id)}`, undefined, other)).status).toBe(404);
  });

  it("arquivo salvo pelo agente volta em files e baixa pela API", async () => {
    const { call, send } = await setup();
    const done = await send({ input: "Salve o arquivo resumo.md com: Tudo certo." });
    const [file] = done.files as { id: string; filename: string }[];
    expect(file).toMatchObject({ object: "file", filename: "resumo.md" });
    const content = await call("GET", `/files/${file?.id}/content`);
    expect(content.headers.get("content-disposition")).toContain("attachment");
    expect(await content.text()).toBe("Tudo certo.");
    // E o mesmo arquivo entra na tarefa seguinte pelo id.
    const next = await send({
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: QUICK },
            { type: "input_file", file_id: file?.id },
          ],
        },
      ],
    });
    expect(next.status).toBe("completed");
  });

  it("a continuação leva o histórico e aparece para a pessoa como uma conversa só", async () => {
    const { rpc, send } = await setup();
    const first = await send({ input: QUICK });
    const second = await send({ input: "Resuma a conversa", previous_response_id: first.id, metadata: {} });
    expect(JSON.stringify(second.output)).toContain("1 mensagens antes");
    const [conversation] = await rpc.conversations.list({});
    expect((await rpc.conversations.get({ id: conversation?.id ?? "" })).runs).toHaveLength(2);
  });

  it("sem trabalhador: a chamada devolve queued no fim da espera e continuar antes do fim dá 409", async () => {
    const { call, send, agent } = await setup({ worker: false, tasks: { waitMs: 30 } });
    const waiting = await send({ input: QUICK });
    expect(waiting).toMatchObject({ status: "queued", output: [], usage: null });
    const early = await call("POST", "/responses", { input: "mais", previous_response_id: waiting.id });
    expect(early.status).toBe(409);
    expect(await early.json()).toMatchObject({ error: { code: "previous_response_in_progress" } });
    const other = await call("POST", "/responses", {
      input: "mais",
      previous_response_id: waiting.id,
      metadata: { agent_id: "00000000-0000-4000-8000-000000000001" },
    });
    expect(await other.json()).toMatchObject({ error: { code: "agent_mismatch" } });
    expect(agent.id).toBe((waiting.metadata as Json).agent_id);
  });

  it("revogar a chave encerra o acompanhamento; desconectar libera a espera; a tarefa segue", async () => {
    const { rpc, call, send, key } = await setup({ worker: false, tasks: { maxOpenPerKey: 1 } });
    const { id } = await send({ input: QUICK, background: true });
    const path = `/responses/${String(id)}`;
    const first = await call("GET", `${path}?stream=true`);
    expect((await call("GET", `${path}?stream=true`)).status).toBe(429);
    await first.body?.cancel();
    const second = await call("GET", `${path}?stream=true`);
    expect(second.status).toBe(200);
    expect(((await (await call("GET", path)).json()) as Json).status).toBe("queued");
    await rpc.apiKeys.revoke({ id: key.id });
    const text = await second.text();
    expect(text).toContain("response.created");
    expect(text).not.toContain("response.completed");
  });
});
