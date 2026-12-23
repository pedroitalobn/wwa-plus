import { ORPCError } from "@orpc/client";
import {
  advanceWorkflows,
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
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const ORG = DEV_IDS.alfaVarejo;
const seed = {
  ...DEV_SEED,
  users: [...DEV_SEED.users, { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" }],
  organizations: DEV_SEED.organizations.map((o) => (o.id === ORG ? { ...o, members: [...o.members, CAIO] } : o)),
};
const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === null ? null : { userId: hint, via: "dev" };
  },
};
const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

async function setup() {
  const store = createMemoryTenancyStore(seed);
  const logs: Record<string, unknown>[] = [];
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
    log: (entry) => logs.push(entry),
  });
  const as = (devUserId: string, workspaceId: string = DEV_IDS.atendimento) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId, workspaceId, environment: "live" }),
    });
  const ana = as(DEV_IDS.ana);
  await ana.agents.create({ name: "Vendas", instructions: "", model: "simulated/scripted", area: "vendas" });
  const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
  const work = async () => {
    for (let i = 0; i < 40; i += 1) {
      const moved = await advanceWorkflows(store.workflows);
      const ran = await runOnce({
        queue: store.runs,
        models: [createSimulatedModel()],
        tools: DEFAULT_TOOLS,
        worker: "w",
        leaseSeconds: 30,
        receipts,
      });
      if (!ran && moved === 0) return;
    }
  };
  const hook = (secret: string, body: string, headers: Record<string, string> = {}) =>
    app.fetch(new Request(`http://api.test/api/hooks/${secret}`, { method: "POST", body, headers }));
  return { as, ana, work, hook, logs };
}
const ORDER = "Quando chegar um pedido, separar os itens. Se faltar produto, avisar Vendas; senão, emitir a nota.";

describe("workflows pela API (E6-001, spec 139)", () => {
  it("da frase ao aviso de outro sistema: cria, edita, simula, ativa, recebe e termina", async () => {
    const { ana, work, hook, logs } = await setup();
    const { id, by } = await ana.workflows.create({ objective: ORDER, locale: "pt-BR", timezone: "America/Sao_Paulo" });
    expect(by).toBe("guide");
    const made = await ana.workflows.get({ id });
    expect(made).toMatchObject({ version: 1, activeVersion: null, issues: [], hasAddress: false });
    expect(made.code).toContain('kind: "decision"');
    const [first, ...rest] = made.definition.steps;
    if (first === undefined) throw new Error("sem passos");
    const saved = await ana.workflows.save({
      id,
      version: 1,
      name: "Pedidos do site",
      definition: { ...made.definition, steps: [{ ...first, text: "Separar os itens e o endereço" }, ...rest] },
    });
    expect(saved).toMatchObject({ name: "Pedidos do site", version: 2 });
    expect(await codeOf(ana.workflows.save({ id, version: 1, name: "x", definition: made.definition }))).toBe(
      "CONFLICT",
    );

    const results: { stepId: string; output: string }[] = [];
    for (;;) {
      const r = await ana.workflows.simulate({ id, version: 2, data: "Pedido 1: falta boné", results });
      if (r.state !== "step") break;
      expect(r.step).toMatchObject({ demo: true, costUsd: 0 });
      results.push({ stepId: r.step.stepId, output: r.step.output });
    }
    expect(results.map((r) => r.stepId)).toEqual(["s1", "s2", "s3"]);
    expect(await ana.runs.list()).toEqual([]);

    await ana.workflows.change({ id, action: "activate" });
    const { secret } = await ana.workflows.createAddress({ id });
    const sent = await hook(secret, '{"pedido": 2}', { "idempotency-key": "p2" });
    expect([sent.status, await sent.json()]).toEqual([202, { received: true, repeated: false }]);
    expect(await (await hook(secret, "x", { "idempotency-key": "p2" })).json()).toMatchObject({ repeated: true });
    expect((await hook("0".repeat(64), "x")).status).toBe(404);
    expect((await hook("curto", "x")).status).toBe(404);
    expect((await hook(secret, "x".repeat(70_000))).status).toBe(413);
    // O segredo não aparece no registro das requisições.
    expect(JSON.stringify(logs)).not.toContain(secret);
    expect(JSON.stringify(logs)).toContain("/api/hooks/***");

    await work();
    const { runs, ...now } = await ana.workflows.get({ id });
    expect(now).toMatchObject({ hasAddress: true, activeVersion: 2 });
    expect(runs).toMatchObject([
      {
        status: "completed",
        startedBy: "event",
        data: '{"pedido": 2}',
        output: "Feito: Emitir a nota.",
        steps: [{}, {}, {}],
      },
    ]);
    expect(await ana.workflows.list()).toMatchObject([{ id, lastRun: { status: "completed" } }]);
  });

  it("quem só usa agentes vê e começa, mas não edita; outra organização não encontra", async () => {
    const { as, ana } = await setup();
    const { id } = await ana.workflows.create({ objective: "Resumir as vendas", locale: "pt-BR", timezone: "UTC" });
    const caio = as(CAIO);
    expect((await caio.workflows.get({ id })).id).toBe(id);
    expect(await codeOf(caio.workflows.change({ id, action: "delete" }))).toBe("FORBIDDEN");
    expect(await codeOf(caio.workflows.simulate({ id, version: 1, data: "", results: [] }))).toBe("FORBIDDEN");
    // Desligado não começa, nem para quem pode.
    expect(await codeOf(caio.workflows.start({ id, data: "" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.workflows.change({ id, action: "activate" }))).toBe("BAD_REQUEST");
    const bruno = as(DEV_IDS.bruno, DEV_IDS.suporte);
    expect(await codeOf(bruno.workflows.get({ id }))).toBe("NOT_FOUND");
    expect(await codeOf(bruno.workflows.change({ id, action: "delete" }))).toBe("NOT_FOUND");
  });

  it("entrada inválida não chega ao motor", async () => {
    const { ana } = await setup();
    const { id } = await ana.workflows.create({ objective: "Resumir as vendas", locale: "pt-BR", timezone: "UTC" });
    const { definition } = await ana.workflows.get({ id });
    const step = definition.steps[0];
    const save = (change: object) =>
      codeOf(ana.workflows.save({ id, version: 1, name: "x", definition, ...change } as never));
    const w = ana.workflows;
    expect(
      await Promise.all([
        codeOf(w.create({ objective: "curto", locale: "pt-BR", timezone: "UTC" })),
        codeOf(w.create({ objective: "Resumir as vendas", locale: "pt-BR", timezone: "Marte" })),
        save({ name: " " }),
        save({ definition: { ...definition, steps: [{ ...step, kind: "code" }] } }),
        save({ definition: { ...definition, steps: [step, step] } }),
        save({ definition: { ...definition, trigger: { kind: "schedule", text: "x", subject: "x" } } }),
        codeOf(w.get({ id: "x" })),
        codeOf(w.revert({ id, version: 0, to: 1 })),
        codeOf(w.simulate({ id, version: 1, data: "x".repeat(20_001), results: [] })),
        codeOf(w.change({ id, action: "explode" } as never)),
        codeOf(w.createAddress({ id: "x" })),
        codeOf(w.start({ id, data: "x".repeat(20_001) })),
        codeOf(w.cancelRun({ runId: "x" })),
      ]),
    ).toEqual(Array.from({ length: 13 }, () => "BAD_REQUEST"));
    expect(await codeOf(w.cancelRun({ runId: id }))).toBe("NOT_FOUND");
  });
});
