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
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
  });
  const as = (devUserId: string, workspaceId: string = DEV_IDS.atendimento) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId, workspaceId, environment: "live" }),
    });
  const ana = as(DEV_IDS.ana);
  const agent = await ana.agents.create({
    name: "Vendas",
    instructions: "",
    model: "simulated/scripted",
    area: "vendas",
  });
  const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
  const work = async () => {
    const deps = { queue: store.runs, models: [createSimulatedModel()], tools: DEFAULT_TOOLS, worker: "w" };
    while (await runOnce({ ...deps, leaseSeconds: 30, receipts }));
  };
  return { as, ana, agent, work };
}
const locale = "pt-BR" as const;
const RULE = "Desconto até 5% livre, até 10% com aprovação, nunca mais que isso";
const at = ({ version, revision }: { version: number; revision: number }) => ({ version, revision, locale });

describe("regras da empresa pela API (E6-004, specs 073 e 074)", () => {
  it("escreve, testa, publica e a aprovação chega com a regra", async () => {
    const { ana, agent, work } = await setup();
    const empty = await ana.conduct.get({ locale });
    expect(empty).toEqual({
      version: 0,
      revision: 0,
      draft: false,
      rules: [],
      scenarios: [],
      publishedVersion: null,
      ready: false,
      history: [],
    });
    const { rule, by } = await ana.conduct.compile({ text: RULE, timezone: "America/Sao_Paulo" });
    expect([by, rule.check]).toMatchObject(["guide", { kind: "limit", ask: 5, block: 10 }]);
    const draft = await ana.conduct.save({ ...at(empty), rules: [rule] });
    expect(draft).toMatchObject({ version: 1, draft: true, ready: false, publishedVersion: null });
    expect(await codeOf(ana.conduct.save({ ...at(empty), rules: [] }))).toBe("CONFLICT");
    expect(await codeOf(ana.conduct.publish(at(draft)))).toBe("BAD_REQUEST");
    for (const s of draft.scenarios)
      expect(await ana.conduct.try({ ...at(draft), scenarioId: s.id, agentId: agent.id })).toMatchObject({
        result: s.expect === "pass" ? "passed" : "held",
        demo: true,
      });
    expect(await ana.conduct.get({ locale })).toMatchObject({ ready: true, revision: draft.revision });
    expect(await ana.conduct.publish(at(draft))).toMatchObject({
      draft: false,
      publishedVersion: 1,
      history: [{ version: 1, rules: [{ text: RULE }] }],
    });
    expect(await ana.conduct.rules()).toEqual({ rules: [RULE] });
    expect(await ana.runs.list()).toEqual([]);

    await ana.runs.start({ agentId: agent.id, input: 'Mande para loja@cliente.example: "8% de desconto"' });
    await work();
    expect(await ana.approvals.list()).toMatchObject([
      { tool: "send_email", conduct: { outcome: "ask", hits: [{ rule: RULE, seen: "8% de desconto" }] } },
    ]);
  });

  it("quem só usa agentes lê e não muda; quem administra só um workspace também não; outra organização não vê", async () => {
    const { as, ana } = await setup();
    const { rule } = await ana.conduct.compile({ text: RULE, timezone: "UTC" });
    const draft = await ana.conduct.save({ version: 0, revision: 0, locale, rules: [rule] });
    const caio = as(CAIO);
    expect(await caio.conduct.get({ locale })).toMatchObject({ rules: [{ text: RULE }] });
    expect(await codeOf(caio.conduct.save({ ...at(draft), rules: [] }))).toBe("FORBIDDEN");
    const lead = await ana.functions.create({ organizationId: ORG, name: "Líder", roles: ["system:admin"] });
    await ana.assignments.create({
      organizationId: ORG,
      userId: CAIO,
      functionId: lead.id,
      scope: { type: "workspace", workspaceId: DEV_IDS.atendimento },
    });
    expect(await codeOf(caio.agents.create({ name: "X", instructions: "", model: "simulated/scripted" }))).toBe("OK");
    expect(await codeOf(caio.conduct.save({ ...at(draft), rules: [] }))).toBe("FORBIDDEN");
    expect(await codeOf(caio.conduct.publish(at(draft)))).toBe("FORBIDDEN");
    expect(await as(DEV_IDS.bruno, DEV_IDS.suporte).conduct.get({ locale })).toMatchObject({ rules: [], version: 0 });
  });

  it("entrada inválida não chega ao banco", async () => {
    const { ana, agent } = await setup();
    const rule = { id: "r1", text: RULE, check: { kind: "guidance" as const } };
    const save = (rules: unknown) => codeOf(ana.conduct.save({ version: 0, revision: 0, locale, rules } as never));
    expect(await save([{ ...rule, id: "../x" }])).toBe("BAD_REQUEST");
    expect(await save([rule, rule])).toBe("BAD_REQUEST");
    expect(await save([{ ...rule, check: { kind: "forbid", about: ["de"], approval: false } }])).toBe("BAD_REQUEST");
    expect(await save([{ ...rule, check: { kind: "shell" } }])).toBe("BAD_REQUEST");
    expect(await codeOf(ana.conduct.get({ locale: "fr" } as never))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.conduct.compile({ text: "oi", timezone: "UTC" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.conduct.compile({ text: RULE, timezone: "Marte" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.conduct.try({ version: 1, revision: 1, locale, scenarioId: "x", agentId: agent.id }))).toBe(
      "CONFLICT",
    );
    expect(await codeOf(ana.conduct.publish({ version: -1, revision: 0, locale }))).toBe("BAD_REQUEST");
  });
});
