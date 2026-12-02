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

describe("tabelas da organização pela API (spec 151)", () => {
  it("dono da estrutura, acesso por time, versões, exclusão lógica, agente que insere e a auditoria da tabela", async () => {
    const { as, store } = setup();
    const ana = as(DEV_IDS.ana);
    const caio = as(CAIO);
    const table = await ana.tables.create({
      name: "Clientes em atraso",
      columns: [
        { key: "cliente", label: "Cliente", type: "text" },
        { key: "valor", label: "Valor", type: "number" },
        { key: "pago", label: "Pago", type: "boolean" },
      ],
    });
    expect(table).toMatchObject({ access: "owner", ownerUserId: DEV_IDS.ana, grants: [] });
    expect(await codeOf(ana.tables.create({ name: "clientes em atraso", columns: table.columns }))).toBe("BAD_REQUEST");

    // Sem time com acesso, a tabela não existe para o Caio.
    expect(await caio.tables.list()).toEqual([]);
    expect(await codeOf(caio.tables.get({ id: table.id }))).toBe("NOT_FOUND");

    const dept = await ana.departments.create({ organizationId: ORG, name: "Financeiro" });
    const team = await ana.teams.create({ organizationId: ORG, name: "Cobrança", departmentId: dept.id });
    const members = (await ana.directory.get({ organizationId: ORG })).members;
    const caioMember = members.find((m) => m.userId === CAIO);
    await ana.memberships.add({ organizationId: ORG, teamId: team.id, memberId: caioMember?.id ?? "" });

    await ana.tables.setAccess({ id: table.id, teamId: team.id, access: "read" });
    expect((await caio.tables.list()).map((t) => [t.name, t.access])).toEqual([["Clientes em atraso", "read"]]);
    expect(await codeOf(caio.tables.insertRow({ id: table.id, values: { cliente: "Loja A" } }))).toBe("FORBIDDEN");
    expect(await codeOf(caio.tables.setAccess({ id: table.id, teamId: team.id, access: "write" }))).toBe("FORBIDDEN");

    await ana.tables.setAccess({ id: table.id, teamId: team.id, access: "write" });
    const row = await caio.tables.insertRow({ id: table.id, values: { cliente: "Loja A", valor: 120, pago: false } });
    expect(row).toMatchObject({ version: 1, createdByKind: "person", createdBy: CAIO });
    expect(await codeOf(caio.tables.insertRow({ id: table.id, values: { valor: "muito" } }))).toBe("BAD_REQUEST");
    expect(await codeOf(caio.tables.insertRow({ id: table.id, values: { inexistente: "x" } }))).toBe("BAD_REQUEST");
    const edited = await caio.tables.updateRow({ id: table.id, rowId: row.id, values: { pago: true } });
    expect(edited).toMatchObject({ version: 2, data: { cliente: "Loja A", valor: 120, pago: true } });

    // Só o dono muda colunas.
    const column = { key: "vencimento", label: "Vencimento", type: "date" as const };
    expect(await codeOf(caio.tables.addColumn({ id: table.id, column }))).toBe("FORBIDDEN");
    await ana.tables.addColumn({ id: table.id, column });

    // O agente insere pela execução quando está num time com acesso de escrita.
    const agent = await ana.agents.create({
      name: "Cobrador",
      instructions: "",
      model: "simulated/scripted",
      area: "financas",
    });
    const task = "Anote na tabela Clientes em atraso: cliente=Loja B; valor=80; pago=false; vencimento=2026-12-10";
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    const deps = {
      receipts,
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    const denied = await ana.runs.start({ agentId: agent.id, input: task });
    await runOnce(deps);
    expect((await ana.runs.get({ id: denied.id })).output).toBe(
      "Sem acesso de escrita à tabela Clientes em atraso: o agente precisa estar num time com acesso.",
    );
    const agentMember = (await ana.directory.get({ organizationId: ORG })).members.find(
      (m) => m.kind === "agent" && m.name === "Cobrador",
    );
    await ana.memberships.add({ organizationId: ORG, teamId: team.id, memberId: agentMember?.id ?? "" });
    const allowed = await ana.runs.start({ agentId: agent.id, input: task });
    await runOnce(deps);
    expect((await ana.runs.get({ id: allowed.id })).output).toBe("Linha inserida na tabela Clientes em atraso.");

    await caio.tables.deleteRow({ id: table.id, rowId: row.id });
    const view = await caio.tables.get({ id: table.id });
    expect(view.rows.map((r) => [r.data.cliente, r.createdByKind])).toEqual([["Loja B", "agent"]]);
    expect(view.table.columns.map((c) => c.key)).toEqual(["cliente", "valor", "pago", "vencimento"]);
    const actions = view.history.map((h) => `${h.actorKind}:${h.action}`);
    for (const a of [
      "person:table.created",
      "person:table.access_changed",
      "person:table.row_inserted",
      "person:table.row_updated",
      "person:table.column_added",
      "agent:table.row_inserted",
      "person:table.row_deleted",
    ]) {
      expect(actions).toContain(a);
    }
  });

  it("entrada inválida não chega ao núcleo", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    expect(
      await codeOf(ana.tables.create({ name: "X", columns: [{ key: "Com Espaço", label: "x", type: "text" }] })),
    ).toBe("BAD_REQUEST");
    expect(await codeOf(ana.tables.create({ name: "X", columns: [] }))).toBe("BAD_REQUEST");
  });
});
