import { ORPCError } from "@orpc/client";
import {
  createMemoryTenancyStore,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  runOnce,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === DEV_IDS.ana || hint === DEV_IDS.bruno ? { userId: hint, via: "dev" } : null;
  },
};

function setup() {
  const store = createMemoryTenancyStore(DEV_SEED);
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
  });
  const client = (devUserId: string, workspaceId: string) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId, workspaceId, environment: "test" }),
    });
  return { store, ana: client(DEV_IDS.ana, DEV_IDS.atendimento), bruno: client(DEV_IDS.bruno, DEV_IDS.suporte) };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("agentes e execuções pela API (spec 010)", () => {
  it("cria agente, põe execução na fila, o trabalhador executa e o diário aparece; outro tenant não vê", async () => {
    const { store, ana, bruno } = setup();
    const listed = await ana.agents.list();
    expect(listed).toEqual({ agents: [], models: ["simulated/scripted"] });
    const agent = await ana.agents.create({
      name: "Pesquisador",
      instructions: "Seja breve.",
      model: "simulated/scripted",
    });
    const run = await ana.runs.start({ agentId: agent.id, input: "Faça 2 passos de 0 segundos" });
    expect(run).toMatchObject({ status: "queued", claims: 0, output: null });

    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    expect(await runOnce(deps)).toBe(true);
    const detail = await ana.runs.get({ id: run.id });
    expect(detail).toMatchObject({ status: "completed", output: "Concluí os 2 passos.", claims: 1 });
    expect(detail.events.filter((e) => e.kind === "tool_result")).toHaveLength(2);
    expect((await ana.runs.list()).map((r) => r.id)).toEqual([run.id]);

    expect(await codeOf(bruno.runs.get({ id: run.id }))).toBe("NOT_FOUND");
    expect(await codeOf(bruno.runs.start({ agentId: agent.id, input: "oi" }))).toBe("NOT_FOUND");
    expect(await bruno.runs.list()).toEqual([]);
  });

  it("cancelar na fila encerra sem o trabalhador pegar", async () => {
    const { store, ana } = setup();
    const agent = await ana.agents.create({ name: "A", instructions: "", model: "simulated/scripted" });
    const run = await ana.runs.start({ agentId: agent.id, input: "Faça 3 passos" });
    expect(await ana.runs.cancel({ id: run.id })).toEqual({ id: run.id });
    expect((await ana.runs.get({ id: run.id })).status).toBe("canceled");
    expect(await store.runs.claim("t", 5)).toBeNull();
  });

  it("entrada inválida: BAD_REQUEST no contrato ou no núcleo; id inexistente: NOT_FOUND", async () => {
    const { ana } = setup();
    expect(await codeOf(ana.agents.create({ name: "", instructions: "", model: "simulated/scripted" }))).toBe(
      "BAD_REQUEST",
    );
    expect(await codeOf(ana.agents.create({ name: "X", instructions: "", model: "openai/gpt-x" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.runs.start({ agentId: "00000000-0000-4000-8000-0000000f0000", input: " " }))).toBe(
      "BAD_REQUEST",
    );
    expect(
      await codeOf(ana.runs.start({ agentId: "00000000-0000-4000-8000-0000000f0000", input: "Faça 1 passo" })),
    ).toBe("NOT_FOUND");
    expect(await codeOf(ana.runs.get({ id: "nao-e-uuid" }))).toBe("NOT_FOUND");
  });

  it("Governor e Supervisor (spec 043): teto e resultado repetido escalam; teto fora da faixa é BAD_REQUEST", async () => {
    const { store, ana } = setup();
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    const agent = await ana.agents.create({ name: "Conferente", instructions: "", model: "simulated/scripted" });

    const capped = await ana.runs.start({ agentId: agent.id, input: "Faça 20 passos de 0 segundos", budgetUsd: 0.01 });
    expect(capped).toMatchObject({ budgetMicros: 10_000, spentMicros: 0, escalation: null });
    await runOnce(deps);
    const stopped = await ana.runs.get({ id: capped.id });
    expect(stopped.status).toBe("escalated");
    expect(stopped.escalation).toEqual({ reason: "budget", spentMicros: stopped.spentMicros, budgetMicros: 10_000 });

    const loop = await ana.runs.start({ agentId: agent.id, input: "Confira o saldo em 4 tentativas" });
    await runOnce(deps);
    expect(await ana.runs.get({ id: loop.id })).toMatchObject({
      status: "escalated",
      escalation: { reason: "repeated_result", tool: "check", attempts: 2 },
    });

    for (const budgetUsd of [0, -1, 1001]) {
      expect(await codeOf(ana.runs.start({ agentId: agent.id, input: "x", budgetUsd }))).toBe("BAD_REQUEST");
    }
  });
});
