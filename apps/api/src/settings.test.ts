import { ORPCError } from "@orpc/client";
import {
  createMemoryTenancyStore,
  createReceiptSigner,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_RECEIPTS_SEED,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  runOnce,
} from "@wwa/core";
import { createWwaClient, type WwaSelection } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const DUDA = "00000000-0000-4000-8000-00000000dddd";
const ORG = DEV_IDS.alfaVarejo;
const seed = {
  ...DEV_SEED,
  users: [
    ...DEV_SEED.users,
    { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" },
    { id: DUDA, name: "Duda Atendente", email: "duda@alfa.example" },
  ],
  organizations: DEV_SEED.organizations.map((o) => (o.id === ORG ? { ...o, members: [...o.members, CAIO, DUDA] } : o)),
};
const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const known = new Set([DEV_IDS.ana, DEV_IDS.bruno, CAIO, DUDA]);
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint !== null && known.has(hint) ? { userId: hint, via: "dev" } : null;
  },
};

function setup() {
  const store = createMemoryTenancyStore(seed);
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
  });
  const as = (devUserId: string) => {
    const selection: WwaSelection = { devUserId, workspaceId: DEV_IDS.atendimento, environment: "live" };
    return createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => selection,
    });
  };
  return { as, store };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("padrões dos agentes e memória pela API (spec 147)", () => {
  it("agente novo segue o padrão; quem está no padrão acompanha; orçamento próprio difere; membro só lê", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    expect((await ana.settings.agentDefaults()).defaults).toEqual({
      area: "atendimento",
      runBudgetUsd: null,
      reviewDeliveries: false,
      updatedAt: null,
    });
    expect((await ana.settings.setAgentDefaults({ area: "financas", runBudgetUsd: 0.5 })).area).toBe("financas");

    const agent = await ana.agents.create({ name: "Conciliador", instructions: "", model: "simulated/scripted" });
    expect(agent).toMatchObject({ area: "financas", runBudgetUsd: null });
    const budgetOf = async () =>
      (await ana.runs.get({ id: (await ana.runs.start({ agentId: agent.id, input: "Faça 1 passo" })).id }))
        .budgetMicros;
    expect(await budgetOf()).toBe(500_000);

    // O padrão muda e quem está no padrão acompanha.
    await ana.settings.setAgentDefaults({ area: "financas", runBudgetUsd: 0.75 });
    expect(await budgetOf()).toBe(750_000);
    // Orçamento próprio difere do padrão; voltar ao padrão.
    await ana.settings.setAgentBudget({ agentId: agent.id, runBudgetUsd: 0.25 });
    expect(await budgetOf()).toBe(250_000);
    expect((await ana.settings.agentDefaults()).agents.find((a) => a.id === agent.id)?.runBudgetUsd).toBe(0.25);
    await ana.settings.setAgentBudget({ agentId: agent.id, runBudgetUsd: null });
    expect(await budgetOf()).toBe(750_000);
    // Teto no pedido vale mais que tudo.
    const explicit = await ana.runs.start({ agentId: agent.id, input: "Faça 1 passo", budgetUsd: 0.1 });
    expect((await ana.runs.get({ id: explicit.id })).budgetMicros).toBe(100_000);

    // Membro (operador) lê os padrões e não muda.
    expect((await caio.settings.agentDefaults()).defaults.area).toBe("financas");
    expect(await codeOf(caio.settings.setAgentDefaults({ area: "rh", runBudgetUsd: null }))).toBe("FORBIDDEN");
    expect(await codeOf(caio.settings.setAgentBudget({ agentId: agent.id, runBudgetUsd: 1 }))).toBe("FORBIDDEN");
  });

  it("revisão das entregas (spec 132): no agente ou no workspace, e mudar outro padrão não desliga", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    const agent = await ana.agents.create({ name: "Redator", instructions: "", model: "simulated/scripted" });
    expect(agent.reviewDeliveries).toBe(false);
    expect((await ana.agents.setReview({ agentId: agent.id, reviewDeliveries: true })).reviewDeliveries).toBe(true);
    expect(
      await codeOf(ana.agents.setReview({ agentId: agent.id, reviewDeliveries: "sim" as unknown as boolean })),
    ).toBe("BAD_REQUEST");
    expect(await codeOf(ana.agents.setReview({ agentId: crypto.randomUUID(), reviewDeliveries: true }))).toBe(
      "NOT_FOUND",
    );
    expect(await codeOf(as(CAIO).agents.setReview({ agentId: agent.id, reviewDeliveries: false }))).toBe("FORBIDDEN");
    await ana.settings.setAgentDefaults({ area: "vendas", runBudgetUsd: null, reviewDeliveries: true });
    await ana.settings.setAgentDefaults({ area: "rh", runBudgetUsd: 1 });
    await ana.models.setDefaultTeam({ team: "quality" });
    expect((await ana.settings.agentDefaults()).defaults).toMatchObject({ area: "rh", reviewDeliveries: true });
  });

  it("memória: o agente guarda, a pessoa corrige e apaga, busca e o esquecer em todas", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    const agent = await ana.agents.create({ name: "Atendente", instructions: "", model: "simulated/scripted" });
    const other = await ana.agents.create({ name: "Vendedor", instructions: "", model: "simulated/scripted" });
    const run = await ana.runs.start({ agentId: agent.id, input: "Lembre que a Loja Azul paga por boleto" });
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    await runOnce({
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
      receipts,
    });
    expect((await ana.runs.get({ id: run.id })).output).toBe("Guardei na memória: a Loja Azul paga por boleto");

    const saved = await ana.memory.list({ agentId: agent.id });
    expect(saved).toMatchObject([{ content: "a Loja Azul paga por boleto", source: "agent", createdBy: agent.id }]);
    const added = await ana.memory.add({ agentId: other.id, content: "Loja Azul prefere contato à tarde" });
    expect(added).toMatchObject({ source: "person", createdBy: DEV_IDS.ana });
    await ana.memory.add({ agentId: other.id, content: "Loja Verde fecha às 18h" });
    expect((await ana.memory.list({ query: "loja azul" })).length).toBe(2);
    const corrected = await ana.memory.correct({ id: added.id, content: "Loja Azul prefere contato de manhã" });
    expect(corrected.content).toBe("Loja Azul prefere contato de manhã");

    // "Sempre lembrar" (spec 170): quem gerencia marca, e a lista mostra.
    expect(added.pinned).toBe(false);
    expect((await ana.memory.pin({ id: added.id, pinned: true })).pinned).toBe(true);
    expect((await ana.memory.list({ agentId: other.id })).filter((m) => m.pinned).map((m) => m.id)).toEqual([added.id]);
    expect(await codeOf(caio.memory.pin({ id: added.id, pinned: false }))).toBe("FORBIDDEN");
    expect(await codeOf(ana.memory.pin({ id: crypto.randomUUID(), pinned: true }))).toBe("NOT_FOUND");

    // Membro vê, não edita.
    expect((await caio.memory.list({})).length).toBe(3);
    expect(await codeOf(caio.memory.add({ agentId: agent.id, content: "x" }))).toBe("FORBIDDEN");
    expect(await codeOf(caio.memory.forget({ term: "Loja" }))).toBe("FORBIDDEN");

    // Esquecer o titular em todas as memórias; a auditoria guarda só a contagem.
    expect(await ana.memory.forget({ term: "Loja Azul" })).toEqual({ count: 2 });
    expect((await ana.memory.list({})).map((m) => m.content)).toEqual(["Loja Verde fecha às 18h"]);
    const verde = (await ana.memory.list({}))[0];
    await ana.memory.remove({ id: verde?.id ?? "" });
    expect(await ana.memory.list({})).toEqual([]);
    expect(await codeOf(ana.memory.remove({ id: verde?.id ?? "" }))).toBe("NOT_FOUND");
    const actions = (await ana.audit.list({})).map((a) => a.action);
    for (const a of ["memory.added", "memory.corrected", "memory.pinned", "memory.forgotten", "memory.deleted"])
      expect(actions).toContain(a);
    expect(JSON.stringify(await ana.audit.list({}))).not.toContain("Loja Azul");
  });
});
