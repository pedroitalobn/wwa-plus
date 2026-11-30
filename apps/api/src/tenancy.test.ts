import { ORPCError } from "@orpc/client";
import { createMemoryTenancyStore, DEV_IDS, DEV_SEED, type HealthPort, type IdentityResolver } from "@wwa/core";
import { createWwaClient, type WwaSelection } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const known = new Set<string>([DEV_IDS.ana, DEV_IDS.bruno]);
const devResolver: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint !== null && known.has(hint) ? { userId: hint, via: "dev" } : null;
  },
};

function setup(environment: "development" | "production" = "development") {
  const store = createMemoryTenancyStore(DEV_SEED);
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment },
    tenancy: {
      store,
      identities: environment === "production" ? null : devResolver,
      devIdentities:
        environment === "production"
          ? null
          : async () => [
              { id: DEV_IDS.ana, name: "Ana Alfa", email: "ana@alfa.example", organizations: ["Alfa Varejo"] },
            ],
    },
  });
  const as = (selection: WwaSelection) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (request) => Promise.resolve(app.fetch(request)),
      selection: () => selection,
    });
  return { app, as };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

const anaLive: WwaSelection = { devUserId: DEV_IDS.ana, workspaceId: DEV_IDS.atendimento, environment: "live" };
const brunoLive: WwaSelection = { devUserId: DEV_IDS.bruno, workspaceId: DEV_IDS.suporte, environment: "live" };

describe("identidade e contexto", () => {
  it("sem identidade: UNAUTHORIZED em contexto e anotações", async () => {
    const { as } = setup();
    expect(await codeOf(as({}).tenancy.context())).toBe("UNAUTHORIZED");
    expect(await codeOf(as({ workspaceId: DEV_IDS.atendimento }).notes.list())).toBe("UNAUTHORIZED");
    expect(await codeOf(as({ devUserId: "00000000-0000-4000-8000-00000000ffff" }).tenancy.context())).toBe(
      "UNAUTHORIZED",
    );
  });
  it("tenancy.context mostra só o alcance da pessoa", async () => {
    const { as } = setup();
    const reach = await as({ devUserId: DEV_IDS.bruno }).tenancy.context();
    expect(reach.user.name).toBe("Bruno Beta");
    expect(reach.organizations.map((o) => o.name)).toEqual(["Beta Serviços"]);
  });
  it("workspace de outra organização, inexistente ou ausente: NOT_FOUND", async () => {
    const { as } = setup();
    for (const workspaceId of [DEV_IDS.suporte, "00000000-0000-4000-8000-00000000ffff", "x", undefined]) {
      expect(await codeOf(as({ devUserId: DEV_IDS.ana, workspaceId }).notes.list())).toBe("NOT_FOUND");
    }
  });
  it("ambiente inválido no cabeçalho: BAD_REQUEST", async () => {
    const { app } = setup();
    const response = await app.request("/rpc/notes/list", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-wwa-dev-user": DEV_IDS.ana,
        "x-wwa-workspace": DEV_IDS.atendimento,
        "x-wwa-environment": "prod",
      },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(400);
  });
});

describe("anotações pela API", () => {
  it("isola organizações: id alheio e inexistente dão a mesma resposta", async () => {
    const { as } = setup();
    const note = await as(anaLive).notes.create({ title: "Só da Alfa", body: "" });
    expect((await as(brunoLive).notes.list()).map((n) => n.id)).not.toContain(note.id);
    const alheio = await codeOf(as(brunoLive).notes.update({ id: note.id, title: "x" }));
    const inexistente = await codeOf(
      as(brunoLive).notes.update({ id: "00000000-0000-4000-8000-00000000ffff", title: "x" }),
    );
    expect([alheio, inexistente]).toEqual(["NOT_FOUND", "NOT_FOUND"]);
    expect(await codeOf(as(brunoLive).notes.remove({ id: note.id }))).toBe("NOT_FOUND");
    expect((await as(anaLive).notes.list())[0]?.title).toBe("Só da Alfa");
  });
  it("isola ambientes", async () => {
    const { as } = setup();
    const anaTest = { ...anaLive, environment: "test" as const };
    const note = await as(anaTest).notes.create({ title: "Rascunho" });
    expect(note.environment).toBe("test");
    expect(note.body).toBe("");
    expect(await as(anaLive).notes.list()).toEqual([]);
    expect((await as(anaTest).notes.list()).map((n) => n.id)).toEqual([note.id]);
  });
  it.each([
    ["título vazio", { title: "  " }],
    ["título longo", { title: "x".repeat(201) }],
    ["corpo longo", { title: "ok", body: "x".repeat(10001) }],
  ])("recusa %s com BAD_REQUEST", async (_caso, input) => {
    const { as } = setup();
    expect(await codeOf(as(anaLive).notes.create(input as { title: string }))).toBe("BAD_REQUEST");
  });
  it("alteração sem campo: BAD_REQUEST", async () => {
    const { as } = setup();
    expect(await codeOf(as(anaLive).notes.update({ id: DEV_IDS.ana }))).toBe("BAD_REQUEST");
  });
  it("auditoria registra criar, alterar e apagar, só no tenant", async () => {
    const { as } = setup();
    const note = await as(anaLive).notes.create({ title: "t" });
    await as(anaLive).notes.update({ id: note.id, body: "novo" });
    await as(anaLive).notes.remove({ id: note.id });
    const entries = await as(anaLive).audit.list({});
    expect(entries.map((e) => e.action)).toEqual(["note.deleted", "note.updated", "note.created"]);
    expect(await as(brunoLive).audit.list({ limit: 10 })).toEqual([]);
    expect(await codeOf(as(anaLive).audit.list({ limit: 0 }))).toBe("BAD_REQUEST");
  });
});

describe("identidade de desenvolvimento", () => {
  it("lista pessoas fora de produção", async () => {
    const { as } = setup();
    expect((await as({}).dev.identities()).map((p) => p.name)).toEqual(["Ana Alfa"]);
  });
  it("não existe em produção, e o cabeçalho de dev é ignorado", async () => {
    const { as } = setup("production");
    expect(await codeOf(as({}).dev.identities())).toBe("NOT_FOUND");
    expect(await codeOf(as(anaLive).notes.list())).toBe("UNAUTHORIZED");
  });
});

describe("sem tenancy configurada", () => {
  it("procedimentos de workspace respondem SERVICE_UNAVAILABLE e o status continua", async () => {
    const app = createApp({
      ports: [up("database"), up("messaging")],
      config: { version: "1.0.0", environment: "test" },
    });
    const client = createWwaClient({ baseUrl: "http://api.test", fetch: (r) => Promise.resolve(app.fetch(r)) });
    expect(await codeOf(client.notes.list())).toBe("SERVICE_UNAVAILABLE");
    expect((await client.system.status()).overall).toBe("ok");
  });
});

describe("política de 2FA da organização (spec 003)", () => {
  it("só a dona muda; depois, quem não tem 2FA recebe TWO_FACTOR_REQUIRED", async () => {
    const { as } = setup();
    expect(
      await codeOf(
        as({ devUserId: DEV_IDS.bruno }).organizations.setRequireTwoFactor({
          organizationId: DEV_IDS.alfaVarejo,
          required: true,
        }),
      ),
    ).toBe("NOT_FOUND");
    expect(
      await as({ devUserId: DEV_IDS.ana }).organizations.setRequireTwoFactor({
        organizationId: DEV_IDS.alfaVarejo,
        required: true,
      }),
    ).toEqual({
      organizationId: DEV_IDS.alfaVarejo,
      requireTwoFactor: true,
    });
    expect(await codeOf(as(anaLive).notes.list())).toBe("TWO_FACTOR_REQUIRED");
    const reach = await as({ devUserId: DEV_IDS.ana }).tenancy.context();
    expect(reach.organizations.find((o) => o.id === DEV_IDS.alfaVarejo)).toMatchObject({
      role: "owner",
      requireTwoFactor: true,
    });
    expect(reach.user.twoFactorEnabled).toBe(false);
  });
});
