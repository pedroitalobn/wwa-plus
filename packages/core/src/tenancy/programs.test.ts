import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "./fixture.ts";
import { createMemoryTenancyStore } from "./memory.ts";
import {
  createNote,
  getReach,
  identify,
  listAudit,
  listNotes,
  removeNote,
  resolveTenant,
  updateNote,
} from "./programs.ts";
import type { EnvironmentName, Identity, IdentityResolver, TenancyStore } from "./types.ts";

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.result(effect));
const ok = async <A, E>(effect: Effect.Effect<A, E>): Promise<A> => {
  const result = await run(effect);
  if (result._tag !== "Success") throw new Error(`esperava sucesso, veio ${JSON.stringify(result.failure)}`);
  return result.success;
};
const failTag = async <A, E extends { _tag: string }>(effect: Effect.Effect<A, E>) => {
  const result = await run(effect);
  return result._tag === "Failure" ? result.failure._tag : "Success";
};

const ana: Identity = { userId: DEV_IDS.ana, via: "dev" };
const bruno: Identity = { userId: DEV_IDS.bruno, via: "dev" };
const ctx = (store: TenancyStore, who: Identity, workspace: string, env: EnvironmentName = "live") =>
  ok(resolveTenant(store, who, workspace, env));

describe("identify", () => {
  const resolver: IdentityResolver = { resolve: async (hint) => (hint === "ok" ? ana : null) };
  it("recusa sem identidade", async () => {
    expect(await failTag(identify(resolver, undefined))).toBe("Unauthenticated");
  });
  it("devolve a identidade", async () => {
    expect(await ok(identify(resolver, "ok"))).toEqual(ana);
  });
  it("vira Unavailable se o resolvedor falha", async () => {
    const broken: IdentityResolver = { resolve: async () => Promise.reject(new Error("db")) };
    expect(await failTag(identify(broken, "ok"))).toBe("Unavailable");
  });
});

describe("getReach", () => {
  it("mostra só as organizações e workspaces da pessoa", async () => {
    const reach = await ok(getReach(createMemoryTenancyStore(DEV_SEED), ana));
    expect(reach.organizations.map((o) => o.name)).toEqual(["Alfa Logística", "Alfa Varejo"]);
    expect(reach.organizations[1]?.workspaces.map((w) => w.name)).toEqual(["Atendimento", "E-commerce"]);
    expect(reach.organizations[1]?.enterprise.name).toBe("Grupo Alfa");
  });
  it("pessoa inexistente é Unauthenticated", async () => {
    const store = createMemoryTenancyStore(DEV_SEED);
    expect(await failTag(getReach(store, { userId: DEV_IDS.partner, via: "dev" }))).toBe("Unauthenticated");
  });
});

describe("resolveTenant", () => {
  const store = createMemoryTenancyStore(DEV_SEED);
  it("resolve a hierarquia do workspace", async () => {
    expect(await ctx(store, ana, DEV_IDS.atendimento, "test")).toEqual({
      userId: DEV_IDS.ana,
      partnerId: DEV_IDS.partner,
      enterpriseId: DEV_IDS.grupoAlfa,
      organizationId: DEV_IDS.alfaVarejo,
      workspaceId: DEV_IDS.atendimento,
      environment: "test",
    });
  });
  it.each([
    ["de outra organização", DEV_IDS.suporte],
    ["inexistente", "00000000-0000-4000-8000-00000000ffff"],
    ["inválido", "nao-e-uuid"],
    ["ausente", undefined],
  ])("workspace %s é NotFound", async (_caso, workspace) => {
    expect(await failTag(resolveTenant(store, ana, workspace, "live"))).toBe("NotFound");
  });
});

describe("anotações", () => {
  it("isola organizações: B não vê, não altera e não apaga o que é de A", async () => {
    const store = createMemoryTenancyStore(DEV_SEED);
    const a = await ctx(store, ana, DEV_IDS.atendimento);
    const b = await ctx(store, bruno, DEV_IDS.suporte);
    const note = await ok(createNote(store, a, { title: "Só da Alfa", body: "" }));
    expect((await ok(listNotes(store, b))).map((n) => n.id)).not.toContain(note.id);
    expect(await failTag(updateNote(store, b, note.id, { title: "x" }))).toBe("NotFound");
    expect(await failTag(removeNote(store, b, note.id))).toBe("NotFound");
    expect(await failTag(updateNote(store, b, "00000000-0000-4000-8000-00000000ffff", { title: "x" }))).toBe(
      "NotFound",
    );
    expect((await ok(listNotes(store, a)))[0]?.title).toBe("Só da Alfa");
  });
  it("isola ambientes: o que nasce em test não aparece em live", async () => {
    const store = createMemoryTenancyStore(DEV_SEED);
    const test = await ctx(store, ana, DEV_IDS.atendimento, "test");
    const live = await ctx(store, ana, DEV_IDS.atendimento, "live");
    const note = await ok(createNote(store, test, { title: "Rascunho", body: "" }));
    expect(note.environment).toBe("test");
    expect(await ok(listNotes(store, live))).toEqual([]);
    expect((await ok(listNotes(store, test))).map((n) => n.id)).toEqual([note.id]);
  });
  it("audita criar, alterar e apagar, na ordem, só no próprio tenant", async () => {
    let t = 0;
    const store = createMemoryTenancyStore(DEV_SEED, () => new Date(Date.UTC(2026, 10, 30, 12, 0, t++)));
    const a = await ctx(store, ana, DEV_IDS.atendimento);
    const note = await ok(createNote(store, a, { title: "t", body: "" }));
    await ok(updateNote(store, a, note.id, { body: "novo" }));
    await ok(removeNote(store, a, note.id));
    const entries = await ok(listAudit(store, a));
    expect(entries.map((e) => e.action)).toEqual(["note.deleted", "note.updated", "note.created"]);
    expect(entries.every((e) => e.actorId === DEV_IDS.ana && e.targetId === note.id && e.actorKind === "person")).toBe(
      true,
    );
    expect(await ok(listAudit(store, await ctx(store, bruno, DEV_IDS.suporte)))).toEqual([]);
  });
  it("falha do armazenamento vira Unavailable", async () => {
    const store = createMemoryTenancyStore(DEV_SEED);
    const a = await ctx(store, ana, DEV_IDS.atendimento);
    const broken: TenancyStore = { ...store, inTenant: () => Promise.reject(new Error("conexão")) };
    expect(await failTag(listNotes(broken, a))).toBe("Unavailable");
  });
});
