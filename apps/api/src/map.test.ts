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

describe("Mapa Vivo pela API (spec 100)", () => {
  it("o que se sabe de um cliente com recibo, proposta de agente revisada e quais agentes trabalham nele", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    const loja = await ana.map.addEntity({ kind: "cliente", name: "Loja Azul", fact: "paga por boleto" });
    expect((await ana.map.addEntity({ kind: "cliente", name: "loja azul" })).id).toBe(loja.id);
    const contrato = await caio.map.addEntity({ kind: "contrato", name: "Contrato 123" });
    await ana.map.addLink({ fromId: contrato.id, relation: "é do", toId: loja.id });
    expect(await codeOf(ana.map.addLink({ fromId: contrato.id, relation: "é do", toId: loja.id }))).toBe("BAD_REQUEST");

    const agent = await ana.agents.create({
      name: "Cobrador",
      instructions: "",
      model: "simulated/scripted",
      area: "financas",
    });
    const proposer = await ana.runs.start({
      agentId: agent.id,
      input: "Registre no mapa: cliente Loja Azul: prefere contato de manhã",
    });
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    await runOnce({
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
      receipts,
    });
    expect((await ana.runs.get({ id: proposer.id })).output).toBe(
      "Proposta registrada no mapa sobre Loja Azul, aguardando revisão.",
    );
    const working = await ana.runs.start({ agentId: agent.id, input: "Faça 3 passos de cobrança para a Loja Azul" });

    const map = await ana.map.get();
    const facts = map.facts.filter((f) => f.entityId === loja.id);
    expect(facts.map((f) => [f.text, f.status, f.sourceKind])).toEqual([
      ["paga por boleto", "accepted", "person"],
      ["prefere contato de manhã", "proposed", "agent"],
    ]);
    expect(facts[1]?.runId).toBe(proposer.id);
    expect(map.links).toMatchObject([{ fromId: contrato.id, toId: loja.id, relation: "é do", sourceId: DEV_IDS.ana }]);
    const work = map.work.filter((w) => w.entityId === loja.id);
    expect(work.map((w) => [w.runId, w.active])).toEqual(
      expect.arrayContaining([
        [proposer.id, false],
        [working.id, true],
      ]),
    );
    expect(map.agents.find((a) => a.id === agent.id)?.area).toBe("financas");

    // Revisar a proposta: membro não decide; quem gerencia agentes aceita.
    const proposal = facts[1]?.id ?? "";
    expect(await codeOf(caio.map.decide({ kind: "fact", id: proposal, decision: "accepted" }))).toBe("FORBIDDEN");
    await ana.map.decide({ kind: "fact", id: proposal, decision: "accepted" });
    expect((await ana.map.get()).facts.find((f) => f.id === proposal)?.status).toBe("accepted");
    expect(await codeOf(ana.map.decide({ kind: "fact", id: proposal, decision: "rejected" }))).toBe("NOT_FOUND");
  });
});
