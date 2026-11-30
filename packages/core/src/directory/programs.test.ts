import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { createNote, listNotes, removeNote, resolveAuthorizedTenant } from "../tenancy/programs.ts";
import type { Identity } from "../tenancy/types.ts";
import {
  addToTeam,
  createDepartment,
  createTeam,
  deleteDepartment,
  getDirectory,
  removeFromTeam,
  setVisibilityRule,
  updateDepartment,
} from "./programs.ts";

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
const who = (userId: string): Identity => ({ userId, via: "session" });
const ana = who(DEV_IDS.ana);

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tag = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

function setup() {
  const store = createMemoryTenancyStore(seed);
  const ctx = (userId: string) =>
    ok(resolveAuthorizedTenant(store, who(userId), DEV_IDS.atendimento, "live", "notes.read"));
  const titles = async (userId: string) => (await ok(listNotes(store, await ctx(userId)))).map((n) => n.title);
  const memberId = async (userId: string) =>
    (await ok(getDirectory(store, ana, ORG))).members.find((m) => m.userId === userId)?.id ?? "";
  return { store, ctx, titles, memberId };
}

describe("régua de visibilidade (spec 133)", () => {
  it("colegas sem time em comum não se veem; no mesmo time, sim; fora do time, some de novo", async () => {
    const { store, ctx, titles, memberId } = setup();
    const note = await ok(createNote(store, await ctx(CAIO), { title: "Do Caio", body: "" }));
    expect(await titles(DUDA)).toEqual([]);
    expect(await tag(removeNote(store, await ctx(DUDA), note.id))).toBe("NotFound");
    expect(await titles(DEV_IDS.ana)).toContain("Do Caio"); // dona: visibility.all

    const dept = await ok(createDepartment(store, ana, ORG, { name: "Atendimento", parentId: null }));
    const team = await ok(createTeam(store, ana, ORG, { name: "Turno da manhã", departmentId: dept.id }));
    await ok(addToTeam(store, ana, ORG, { teamId: team.id, memberId: await memberId(CAIO), role: "member" }));
    const duda = await ok(
      addToTeam(store, ana, ORG, { teamId: team.id, memberId: await memberId(DUDA), role: "lead" }),
    );
    expect(await titles(DUDA)).toEqual(["Do Caio"]);

    await ok(removeFromTeam(store, ana, ORG, duda.id));
    expect(await titles(DUDA)).toEqual([]);
  });

  it("líder de um departamento vê os times dele e dos subdepartamentos", async () => {
    const { store, ctx, titles, memberId } = setup();
    await ok(createNote(store, await ctx(CAIO), { title: "Do Caio", body: "" }));
    const comercial = await ok(createDepartment(store, ana, ORG, { name: "Comercial", parentId: null }));
    const inside = await ok(createDepartment(store, ana, ORG, { name: "Inside Sales", parentId: comercial.id }));
    const team = await ok(createTeam(store, ana, ORG, { name: "Vendas SP", departmentId: inside.id }));
    await ok(addToTeam(store, ana, ORG, { teamId: team.id, memberId: await memberId(CAIO), role: "member" }));
    expect(await titles(DUDA)).toEqual([]);
    await ok(updateDepartment(store, ana, ORG, { id: comercial.id, leadMemberId: await memberId(DUDA) }));
    expect(await titles(DUDA)).toEqual(["Do Caio"]);
  });

  it("régua aberta: todo membro vê o workspace inteiro; só quem tem access.manage muda", async () => {
    const { store, ctx, titles } = setup();
    await ok(createNote(store, await ctx(CAIO), { title: "Do Caio", body: "" }));
    expect(await tag(setVisibilityRule(store, who(DUDA), ORG, "open"))).toBe("Forbidden");
    await ok(setVisibilityRule(store, ana, ORG, "open"));
    expect(await titles(DUDA)).toEqual(["Do Caio"]);
  });
});

describe("departamentos e times (spec 133)", () => {
  it("regras de borda: sem teams.manage, ciclo, nome repetido, departamento em uso, não membro", async () => {
    const { store } = setup();
    expect(await tag(createDepartment(store, who(CAIO), ORG, { name: "X", parentId: null }))).toBe("Forbidden");
    expect(await tag(getDirectory(store, who(DEV_IDS.bruno), ORG))).toBe("NotFound");
    const a = await ok(createDepartment(store, ana, ORG, { name: "A", parentId: null }));
    const b = await ok(createDepartment(store, ana, ORG, { name: "B", parentId: a.id }));
    expect(await tag(createDepartment(store, ana, ORG, { name: "B", parentId: a.id }))).toBe("Conflict");
    expect(await tag(updateDepartment(store, ana, ORG, { id: a.id, parentId: b.id }))).toBe("InvalidInput");
    expect(await tag(deleteDepartment(store, ana, ORG, a.id))).toBe("Conflict");
    await ok(createTeam(store, ana, ORG, { name: "T", departmentId: b.id }));
    expect(await tag(createTeam(store, ana, ORG, { name: "T", departmentId: b.id }))).toBe("Conflict");
    expect(await tag(deleteDepartment(store, ana, ORG, b.id))).toBe("Conflict");
    const dir = await ok(getDirectory(store, ana, ORG));
    expect(dir.members.map((m) => [m.name, m.kind])).toEqual([
      ["Ana Alfa", "person"],
      ["Caio Colaborador", "person"],
      ["Duda Atendente", "person"],
    ]);
    expect(dir.visibilityRule).toBe("team");
  });
});
