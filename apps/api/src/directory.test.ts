import { ORPCError } from "@orpc/client";
import { createMemoryTenancyStore, DEV_IDS, DEV_SEED, type HealthPort, type IdentityResolver } from "@wwa/core";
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
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store: createMemoryTenancyStore(seed), identities, devIdentities: null },
  });
  const as = (devUserId: string) => {
    const selection: WwaSelection = { devUserId, workspaceId: DEV_IDS.atendimento, environment: "live" };
    return createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => selection,
    });
  };
  return { as };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("diretório e régua pela API (spec 133)", () => {
  it("Duda só vê a anotação do Caio enquanto estão no mesmo time; régua aberta libera", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    const note = await as(CAIO).notes.create({ title: "Do Caio" });
    const dudaSees = async () => (await as(DUDA).notes.list()).map((n) => n.title);
    expect(await dudaSees()).toEqual([]);
    expect(await codeOf(as(DUDA).notes.remove({ id: note.id }))).toBe("NOT_FOUND");

    const dept = await ana.departments.create({ organizationId: ORG, name: "Atendimento" });
    const team = await ana.teams.create({ organizationId: ORG, name: "Turno da manhã", departmentId: dept.id });
    const dir = await ana.directory.get({ organizationId: ORG });
    const memberOf = (userId: string) => dir.members.find((m) => m.userId === userId)?.id ?? "";
    await ana.memberships.add({ organizationId: ORG, teamId: team.id, memberId: memberOf(CAIO) });
    const duda = await ana.memberships.add({
      organizationId: ORG,
      teamId: team.id,
      memberId: memberOf(DUDA),
      role: "lead",
    });
    expect(duda.role).toBe("lead");
    expect(await dudaSees()).toEqual(["Do Caio"]);
    await ana.memberships.remove({ organizationId: ORG, id: duda.id });
    expect(await dudaSees()).toEqual([]);

    expect(await codeOf(as(DUDA).organizations.setVisibilityRule({ organizationId: ORG, rule: "open" }))).toBe(
      "FORBIDDEN",
    );
    await ana.organizations.setVisibilityRule({ organizationId: ORG, rule: "open" });
    expect(await dudaSees()).toEqual(["Do Caio"]);
    expect((await ana.directory.get({ organizationId: ORG })).visibilityRule).toBe("open");
  });

  it("recusa entrada inválida e as regras de borda com o código certo", async () => {
    const { as } = setup();
    const ana = as(DEV_IDS.ana);
    const a = await ana.departments.create({ organizationId: ORG, name: "A" });
    const b = await ana.departments.create({ organizationId: ORG, name: "B", parentId: a.id });
    expect(await codeOf(ana.departments.update({ organizationId: ORG, id: a.id }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.departments.update({ organizationId: ORG, id: a.id, parentId: b.id }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.departments.create({ organizationId: ORG, name: "B", parentId: a.id }))).toBe("CONFLICT");
    expect(await codeOf(ana.departments.remove({ organizationId: ORG, id: a.id }))).toBe("CONFLICT");
    expect(await codeOf(ana.departments.create({ organizationId: ORG, name: "  " }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.teams.create({ organizationId: ORG, name: "T", departmentId: "x" }))).toBe("NOT_FOUND");
  });
});
