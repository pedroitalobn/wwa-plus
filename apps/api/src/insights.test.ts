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

describe("painéis, agenda e biblioteca pela API (specs 141, 142 e 143)", () => {
  it("ROI por área com linha de base, consumo, rotina com nota da execução e arquivo do agente na biblioteca", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    const seller = await ana.agents.create({
      name: "Vendedor",
      instructions: "",
      model: "simulated/scripted",
      area: "vendas",
    });
    const desk = await ana.agents.create({
      name: "Balcão",
      instructions: "",
      model: "simulated/scripted",
      area: "atendimento",
    });
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
      receipts,
    };
    for (let i = 0; i < 2; i++) {
      await ana.runs.start({
        agentId: seller.id,
        input: "Confira o pedido conciliado em 1 tentativa",
        doneWhen: { tool: "check", contains: "OK" },
      });
    }
    await ana.runs.start({ agentId: desk.id, input: "Faça 1 passo de 0 segundos" });
    for (let i = 0; i < 3; i++) await runOnce(deps);

    const before = await ana.insights.panel({ days: 7 });
    const vendas = before.byArea.find((a) => a.area === "vendas");
    expect(vendas).toMatchObject({ runs: 2, delivered: 2, baseline: null, hoursSaved: null, roi: null });
    expect(vendas?.spentMicros).toBeGreaterThan(0);
    expect(vendas?.inputTokens).toBeGreaterThan(0);
    expect(before.byArea.find((a) => a.area === "atendimento")).toMatchObject({
      runs: 1,
      delivered: 0,
      needsReview: 1,
    });
    expect(before.total.runs).toBe(3);
    expect(before.byDay).toHaveLength(1);
    // Por fornecedor e por modelo (spec 142): os dois agentes no mesmo fornecedor, e a soma bate com o total.
    expect(before.byVendor).toHaveLength(1);
    expect(before.byVendor[0]).toMatchObject({
      vendor: "simulated",
      runs: 3,
      inputTokens: before.total.inputTokens,
      outputTokens: before.total.outputTokens,
      spentMicros: before.total.spentMicros,
    });
    expect(before.byVendor[0]?.agents.map((a) => [a.agentId, a.runs]).toSorted()).toEqual(
      [
        [seller.id, 2],
        [desk.id, 1],
      ].toSorted(),
    );
    expect(before.byModel).toMatchObject([{ model: "simulated/scripted", runs: 3 }]);

    expect(await codeOf(caio.insights.setBaseline({ area: "vendas", minutesPerDelivery: 30, hourlyCostUsd: 40 }))).toBe(
      "FORBIDDEN",
    );
    await ana.insights.setBaseline({ area: "vendas", minutesPerDelivery: 30, hourlyCostUsd: 40 });
    const after = (await ana.insights.panel({ days: 7 })).byArea.find((a) => a.area === "vendas");
    expect(after).toMatchObject({ hoursSaved: 1, valueMicros: 40_000_000 });
    expect(after?.roi).toBeCloseTo(40_000_000 / (after?.spentMicros ?? 1), 6);

    // Agenda: rotina diária com a próxima vez no fuso; rodar agora gera a execução ligada à rotina.
    const routine = await ana.agenda.create({
      agentId: seller.id,
      task: "Salve o arquivo relatorio.md com: Resumo do dia de vendas",
      kind: "daily",
      atTime: "08:00",
      timezone: "America/Sao_Paulo",
    });
    expect(new Date(routine.nextRunAt).getTime()).toBeGreaterThan(Date.now());
    expect(await codeOf(ana.agenda.create({ agentId: seller.id, task: "x", kind: "daily", timezone: "UTC" }))).toBe(
      "BAD_REQUEST",
    );
    expect(await codeOf(caio.agenda.runNow({ id: routine.id }))).toBe("FORBIDDEN");
    const run = await ana.agenda.runNow({ id: routine.id });
    expect(run.routineId).toBe(routine.id);
    await runOnce(deps);
    const agenda = await caio.agenda.get();
    expect(agenda.routines.map((r) => r.id)).toEqual([routine.id]);
    expect(agenda.runs.find((r) => r.id === run.id)).toMatchObject({ routineId: routine.id, status: "completed" });
    await ana.agenda.change({ id: routine.id, action: "pause" });
    expect((await ana.agenda.get()).routines[0]?.paused).toBe(true);

    // Biblioteca: o arquivo que o agente salvou, com o espaço usado.
    const library = await caio.files.list({ query: "relatorio" });
    expect(library.files).toMatchObject([
      { name: "relatorio.md", mime: "text/markdown", agentId: seller.id, runId: run.id },
    ]);
    expect(library.storage.totalBytes).toBe(library.files[0]?.sizeBytes);
    const file = await caio.files.get({ id: library.files[0]?.id ?? "" });
    expect(file.content).toBe("Resumo do dia de vendas");
    expect(await codeOf(caio.files.remove({ id: file.id }))).toBe("FORBIDDEN");
    await ana.files.remove({ id: file.id });
    expect((await ana.files.list({})).files).toEqual([]);
  });
});
