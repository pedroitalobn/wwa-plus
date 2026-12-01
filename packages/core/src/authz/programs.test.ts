import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import type { Identity } from "../tenancy/types.ts";
import {
  assignFunction,
  authorize,
  createFunction,
  createRole,
  deleteFunction,
  deleteRole,
  listAccess,
  myPermissions,
  unassignFunction,
} from "./programs.ts";

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const seed = {
  ...DEV_SEED,
  users: [...DEV_SEED.users, { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" }],
  organizations: DEV_SEED.organizations.map((o) =>
    o.id === DEV_IDS.alfaVarejo ? { ...o, members: [...o.members, CAIO] } : o,
  ),
};
const ana: Identity = { userId: DEV_IDS.ana, via: "session" };
const caio: Identity = { userId: CAIO, via: "session" };
const bruno: Identity = { userId: DEV_IDS.bruno, via: "session" };

const run = <A, E>(e: Effect.Effect<A, E>) => Effect.runPromise(Effect.result(e));
const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await run(e);
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tag = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await run(e);
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

describe("gestão de acesso (spec 004)", () => {
  it("Supervisor no Atendimento: auditoria lá, não no E-commerce; remover tira na hora", async () => {
    const store = createMemoryTenancyStore(seed);
    const org = DEV_IDS.alfaVarejo;
    const role = await ok(createRole(store, ana, org, { name: "Ler auditoria", permissions: ["audit.read"] }));
    const fn = await ok(createFunction(store, ana, org, { name: "Supervisor", roles: ["system:operator", role.id] }));
    expect(fn.roles).toEqual(["system:operator", role.id]);

    const inAtendimento = { organizationId: org, workspaceId: DEV_IDS.atendimento };
    const inEcommerce = { organizationId: org, workspaceId: DEV_IDS.ecommerce };
    expect(await tag(authorize(store, caio, "audit.read", inAtendimento))).toBe("Forbidden");

    const a = await ok(
      assignFunction(store, ana, org, {
        userId: CAIO,
        functionId: fn.id,
        scope: { type: "workspace", workspaceId: DEV_IDS.atendimento },
      }),
    );
    expect(await tag(authorize(store, caio, "audit.read", inAtendimento))).toBe("Success");
    expect(await tag(authorize(store, caio, "audit.read", inEcommerce))).toBe("Forbidden");
    expect(await ok(myPermissions(store, caio, inAtendimento))).toEqual([
      "agents.run",
      "audit.read",
      "notes.read",
      "notes.write",
      "web.scrape",
    ]);

    await ok(unassignFunction(store, ana, org, a.id));
    expect(await tag(authorize(store, caio, "audit.read", inAtendimento))).toBe("Forbidden");
  });

  it("só quem tem access.manage administra; não membro não vê a organização", async () => {
    const store = createMemoryTenancyStore(seed);
    const org = DEV_IDS.alfaVarejo;
    expect(await tag(createRole(store, caio, org, { name: "X", permissions: ["notes.read"] }))).toBe("Forbidden");
    expect(await tag(listAccess(store, caio, org))).toBe("Forbidden");
    expect(await tag(listAccess(store, bruno, org))).toBe("NotFound");
    const access = await ok(listAccess(store, ana, org));
    expect(access.members.map((m) => [m.name, m.isOwner])).toEqual([
      ["Ana Alfa", true],
      ["Caio Colaborador", false],
    ]);
  });

  it("regras de borda: catálogo fechado, sem role de dona em função, nome repetido, role em uso, atribuição só para membro", async () => {
    const store = createMemoryTenancyStore(seed);
    const org = DEV_IDS.alfaVarejo;
    expect(await tag(createRole(store, ana, org, { name: "Ruim", permissions: ["tudo.liberado"] }))).toBe(
      "InvalidInput",
    );
    expect(await tag(createFunction(store, ana, org, { name: "Rei", roles: ["system:owner"] }))).toBe("InvalidInput");
    const role = await ok(createRole(store, ana, org, { name: "R", permissions: ["notes.read"] }));
    expect(await tag(createRole(store, ana, org, { name: "R", permissions: ["notes.read"] }))).toBe("Conflict");
    const fn = await ok(createFunction(store, ana, org, { name: "F", roles: [role.id] }));
    expect(await tag(deleteRole(store, ana, org, role.id))).toBe("Conflict");
    expect(
      await tag(
        assignFunction(store, ana, org, { userId: DEV_IDS.bruno, functionId: fn.id, scope: { type: "organization" } }),
      ),
    ).toBe("NotFound");
    expect(
      await tag(
        assignFunction(store, ana, org, {
          userId: CAIO,
          functionId: fn.id,
          scope: { type: "workspace", workspaceId: DEV_IDS.operacoes },
        }),
      ),
    ).toBe("NotFound");
    await ok(deleteFunction(store, ana, org, fn.id));
    expect(await ok(deleteRole(store, ana, org, role.id))).toEqual({ id: role.id });
  });
});
