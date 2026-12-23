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

function setup() {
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

describe("time base pela API (E5-001)", () => {
  it("monta o time na língua de quem pede, com departamento, função e responsável; de novo não duplica", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    const made = await ana.onboarding.activate({ areas: ["chefe", "financas", "tarefas"], locale: "es" });
    expect(made.map((a) => [a.name, a.autonomy])).toEqual([
      ["Jefe", "ask"],
      ["Finanzas", "ask"],
      ["Tareas en masa", "ask"],
    ]);
    expect(made[1]?.instructions).toContain("Nunca pagues, transfieras ni cambies datos bancarios");
    const dir = await ana.directory.get({ organizationId: ORG });
    const seats = made.map((a) => {
      const member = dir.members.find((m) => m.id === a.memberId);
      const team = dir.teams.find((t) => dir.memberships.some((m) => m.memberId === a.memberId && m.teamId === t.id));
      return [dir.departments.find((d) => d.id === team?.departmentId)?.name, member?.title, member?.responsibleUserId];
    });
    expect(seats).toEqual([
      ["Dirección", "Coordinación del equipo", DEV_IDS.ana],
      ["Finanzas", "Caja y cobranza", DEV_IDS.ana],
      ["Servicios del equipo", "Trabajo repetitivo por lotes", DEV_IDS.ana],
    ]);
    expect(await ana.onboarding.activate({ areas: ["chefe", "financas"], locale: "es" })).toEqual([]);
    expect(await ana.directory.get({ organizationId: ORG })).toEqual(dir);
  });

  it("função e responsável: só quem gerencia agentes; o responsável é uma pessoa da organização", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    const [agent] = await ana.onboarding.activate({ areas: ["rh"] });
    const agentId = agent?.id ?? "";
    await ana.agents.setProfile({ agentId, title: "Recrutamento", responsibleUserId: CAIO });
    const member = (await ana.directory.get({ organizationId: ORG })).members.find((m) => m.id === agent?.memberId);
    expect(member).toMatchObject({ title: "Recrutamento", responsibleUserId: CAIO });
    expect(await codeOf(ana.agents.setProfile({ agentId, responsibleUserId: DEV_IDS.bruno }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.agents.setProfile({ agentId }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.agents.setProfile({ agentId: crypto.randomUUID(), title: "X" }))).toBe("NOT_FOUND");
    expect(await codeOf(as(CAIO).agents.setProfile({ agentId, title: "X" }))).toBe("FORBIDDEN");
    expect(await codeOf(as(DEV_IDS.bruno, DEV_IDS.suporte).agents.setProfile({ agentId, title: "X" }))).toBe(
      "NOT_FOUND",
    );
  });

  it("o Chefe divide um pedido amplo entre as áreas e junta; as partes são de quem vê a execução", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const team = await ana.onboarding.activate({ areas: ["chefe", "vendas", "marketing", "financas"] });
    const run = await ana.runs.start({ agentId: team[0]?.id ?? "", input: "Lance a campanha de Natal" });
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS.map((t) => (t.spec.name === "wait" ? { ...t, run: async () => "feito" } : t)),
      worker: "t",
      leaseSeconds: 30,
    };
    while (await runOnce(deps));
    const parts = await ana.runs.parts({ id: run.id });
    expect(parts.map((p) => [team.find((a) => a.id === p.agentId)?.area, p.status])).toEqual([
      ["vendas", "completed"],
      ["marketing", "completed"],
    ]);
    const done = await ana.runs.get({ id: run.id });
    expect(done.status).toBe("completed");
    expect(done.output).toContain("### Marketing: PRONTO");
    expect(await codeOf(as(DEV_IDS.bruno, DEV_IDS.suporte).runs.parts({ id: run.id }))).toBe("NOT_FOUND");
    expect(await codeOf(ana.runs.parts({ id: 1 as unknown as string }))).toBe("BAD_REQUEST");
  });
});
