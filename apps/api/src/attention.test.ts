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

describe("fila de atenção pela API (spec 135)", () => {
  it("quem gerencia agentes recebe o pedido, quem não gerencia não; resolver tira da lista; 'já vi' é de cada pessoa", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    const agent = await ana.agents.create({ name: "Bia", instructions: "", model: "simulated/scripted" });
    const asked = await caio.runs.start({ agentId: agent.id, input: "Envie o e-mail de cobrança para a@b.com" });
    const stuck = await caio.runs.start({ agentId: agent.id, input: "Confira o caixa em 20 tentativas" });
    for (let i = 0; i < 20; i++)
      await runOnce({
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "t",
        leaseSeconds: 5,
      });

    const queue = await ana.attention.list();
    expect(queue.map((i) => i.kind)).toEqual(["approval", "failure"]);
    const [approval] = queue;
    if (approval?.kind !== "approval") throw new Error("esperava uma aprovação");
    expect(approval).toMatchObject({
      runId: asked.id,
      agentName: "Bia",
      approval: { tool: "send_email", arguments: { to: "a@b.com" } },
    });
    expect((await caio.attention.list()).map((i) => i.kind)).toEqual(["failure"]);

    await ana.approvals.decide({ id: approval.approval.id, decision: "refused" });
    expect((await ana.attention.list()).map((i) => i.kind)).toEqual(["failure"]);
    await caio.attention.seen({ runId: stuck.id });
    expect(await caio.attention.list()).toEqual([]);
    expect((await ana.attention.list()).map((i) => i.kind)).toEqual(["failure"]);
  });

  it("entrada inválida e execução que não existe não passam", async () => {
    const ana = setup().as(DEV_IDS.ana);
    expect(await codeOf(ana.attention.seen({ runId: 1 } as never))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.attention.seen({ runId: "00000000-0000-4000-8000-00000000dead" }))).toBe("NOT_FOUND");
  });
});
