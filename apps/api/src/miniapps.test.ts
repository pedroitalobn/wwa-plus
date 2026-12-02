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

describe("mini apps pela API (specs 122 e 123)", () => {
  it("pedir um mini app, aprovar as capacidades, usar pela ponte e publicar fora com aprovação e checagem", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    const agent = await ana.agents.create({
      name: "Construtor",
      instructions: "",
      model: "simulated/scripted",
      area: "ti",
    });
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
      receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
    };
    const run = await caio.runs.start({ agentId: agent.id, input: "Faça um mini app de pedidos de compra" });
    await runOnce(deps);
    expect((await caio.runs.get({ id: run.id })).output).toBe(
      "Mini app criado: Pedidos de compra. Aguarda a aprovação das capacidades (banco, quem_ve).",
    );
    const [app] = await caio.miniApps.list();
    const id = app?.id ?? "";
    const view = await caio.miniApps.get({ id });
    expect(view).toMatchObject({ approved: false, app: { title: "Pedidos de compra", approvedCapabilities: null } });
    expect(view.versions[0]?.capabilities).toEqual(["banco", "quem_ve"]);

    // Antes da aprovação, a ponte não entrega nada; quem só usa não aprova.
    expect(await codeOf(caio.miniApps.call({ id, capability: "banco", method: "list" }))).toBe("FORBIDDEN");
    expect(await codeOf(caio.miniApps.approve({ id }))).toBe("FORBIDDEN");
    await ana.miniApps.approve({ id });
    expect((await caio.miniApps.get({ id })).approved).toBe(true);

    // A ponte com quem está vendo; capacidade fora do manifesto não existe.
    expect(await caio.miniApps.call({ id, capability: "quem_ve", method: "get" })).toEqual({
      name: "Caio Colaborador",
      visitor: false,
    });
    await caio.miniApps.call({
      id,
      capability: "banco",
      method: "insert",
      args: { item: "Café", quantidade: 3, contato: "maria@cliente.com.br" },
    });
    expect(await caio.miniApps.call({ id, capability: "banco", method: "list" })).toMatchObject([
      { data: { item: "Café", quantidade: 3 }, visitor: false },
    ]);
    expect(await codeOf(caio.miniApps.call({ id, capability: "agente", method: "ask" }))).toBe("FORBIDDEN");

    // Publicar fora: pendente, com a checagem de dados sensíveis (o e-mail no registro); o link não abre antes da aprovação.
    expect(await codeOf(caio.miniApps.publish({ id, days: 0 }))).toBe("BAD_REQUEST");
    const pending = await caio.miniApps.publish({ id, days: 7 });
    expect(pending).toMatchObject({ status: "pending", version: 1 });
    expect(pending.findings).toEqual([
      { kind: "email", where: "registro 1", excerpt: expect.stringMatching(/^ma\*+br$/) },
    ]);
    expect(await codeOf(ana.miniApps.openPublic({ token: pending.token }))).toBe("NOT_FOUND");
    expect(await codeOf(caio.miniApps.decide({ id: pending.id, decision: "approve" }))).toBe("FORBIDDEN");
    expect(await codeOf(ana.miniApps.decide({ id: pending.id, decision: "approve" }))).toBe("BAD_REQUEST");
    const active = await ana.miniApps.decide({ id: pending.id, decision: "approve", confirmFindings: true });
    expect(active).toMatchObject({ status: "active", decidedBy: DEV_IDS.ana });

    // O visitante abre só o app e envia um registro; não vê os registros de ninguém.
    const visitor = as("");
    const opened = await visitor.miniApps.openPublic({ token: pending.token });
    expect(opened).toMatchObject({ title: "Pedidos de compra", capabilities: ["banco", "quem_ve"] });
    expect(await visitor.miniApps.callPublic({ token: pending.token, capability: "quem_ve", method: "get" })).toEqual({
      name: null,
      visitor: true,
    });
    expect(await visitor.miniApps.callPublic({ token: pending.token, capability: "banco", method: "list" })).toEqual(
      [],
    );
    await visitor.miniApps.callPublic({
      token: pending.token,
      capability: "banco",
      method: "insert",
      args: { item: "Leite" },
    });
    const rows = (await caio.miniApps.call({ id, capability: "banco", method: "list" })) as { visitor: boolean }[];
    expect(rows.map((r) => r.visitor)).toEqual([false, true]);

    // Revogar fecha o link.
    await ana.miniApps.decide({ id: pending.id, decision: "revoke" });
    expect(await codeOf(visitor.miniApps.openPublic({ token: pending.token }))).toBe("NOT_FOUND");
    expect(await codeOf(visitor.miniApps.openPublic({ token: "curto" }))).toBe("NOT_FOUND");
  });
});
