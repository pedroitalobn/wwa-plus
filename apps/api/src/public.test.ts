import { publicContract } from "@wwa/contracts";
import { createMemoryTenancyStore, DEV_IDS, DEV_SEED, type HealthPort, type IdentityResolver } from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { PUBLIC_ACCESS } from "./public.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === DEV_IDS.ana || hint === DEV_IDS.bruno ? { userId: hint, via: "dev" } : null;
  },
};

function setup() {
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store: createMemoryTenancyStore(DEV_SEED), identities, devIdentities: null },
  });
  const rpc = (environment: "live" | "test") =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId: DEV_IDS.ana, workspaceId: DEV_IDS.atendimento, environment }),
    });
  const call = (
    method: string,
    path: string,
    init: { key?: string; body?: unknown; headers?: Record<string, string> } = {},
  ) =>
    app.request(`/v1${path}`, {
      method,
      headers: {
        ...(init.key ? { authorization: `Bearer ${init.key}` } : {}),
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
        ...init.headers,
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  return { app, rpc, call };
}

describe("API pública /v1 (spec 007)", () => {
  it("toda rota pública declara o que exige", () => {
    const paths = Object.entries(publicContract).flatMap(([k, v]) =>
      "~orpc" in v ? [k] : Object.keys(v).map((p) => `${k}.${p}`),
    );
    expect(paths.sort()).toEqual(Object.keys(PUBLIC_ACCESS).sort());
  });

  it("chave wwa_test de leitura: lê o ambiente de teste do workspace, escrita dá 403, sem chave 401", async () => {
    const { rpc, call } = setup();
    await rpc("test").notes.create({ title: "Do teste" });
    await rpc("live").notes.create({ title: "Do live" });
    const { key, secret } = await rpc("test").apiKeys.create({ name: "Leitura", scopes: ["notes.read"] });
    expect(secret).toMatch(/^wwa_test_/);
    expect(key).toMatchObject({ name: "Leitura", scopes: ["notes.read"], environment: "test", revokedAt: null });

    const list = await call("GET", "/notes", { key: secret, headers: { "x-wwa-workspace": DEV_IDS.ecommerce } });
    expect(list.status).toBe(200);
    expect(list.headers.get("wwa-version")).toBe("2026-12-01");
    const titles = ((await list.json()) as { data: { title: string }[] }).data.map((n) => n.title);
    expect(titles).toContain("Do teste");
    expect(titles).not.toContain("Do live");

    const write = await call("POST", "/notes", { key: secret, body: { title: "Não pode" } });
    expect(write.status).toBe(403);
    expect(((await write.json()) as { code: string }).code).toBe("FORBIDDEN");
    expect((await rpc("test").notes.list()).map((n) => n.title)).not.toContain("Não pode");

    const me = (await (await call("GET", "/me", { key: secret })).json()) as {
      permissions: string[];
      environment: string;
    };
    expect(me).toMatchObject({ environment: "test", permissions: ["notes.read"] });

    expect((await call("GET", "/notes")).status).toBe(401);
    expect((await call("GET", "/notes", { key: "wwa_test_inexistente0000000000000" })).status).toBe(401);
    await rpc("test").apiKeys.revoke({ id: key.id });
    expect((await call("GET", "/notes", { key: secret })).status).toBe(401);
  });

  it("Idempotency-Key: repetir a escrita dá um só efeito e a mesma resposta; corpo diferente dá 409", async () => {
    const { rpc, call } = setup();
    const { secret } = await rpc("test").apiKeys.create({ name: "Escrita", scopes: ["notes.read", "notes.write"] });
    const send = (title: string) =>
      call("POST", "/notes", { key: secret, body: { title }, headers: { "idempotency-key": "pedido-42" } });
    const first = await send("Uma vez só");
    expect(first.status).toBe(201);
    const created = (await first.json()) as { id: string };
    const again = await send("Uma vez só");
    expect(again.status).toBe(201);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect(((await again.json()) as { id: string }).id).toBe(created.id);
    expect((await rpc("test").notes.list()).filter((n) => n.title === "Uma vez só")).toHaveLength(1);
    expect((await send("Outra coisa")).status).toBe(409);
  });

  it("versão por data e documento OpenAPI", async () => {
    const { call } = setup();
    expect((await call("GET", "/notes", { headers: { "wwa-version": "2020-01-01" } })).status).toBe(400);
    const doc = (await (await call("GET", "/openapi.json")).json()) as {
      openapi: string;
      paths: Record<string, unknown>;
    };
    expect(doc.openapi).toMatch(/^3\./);
    expect(Object.keys(doc.paths).sort()).toEqual([
      "/agents",
      "/audit",
      "/files/{id}",
      "/files/{id}/content",
      "/harnesses",
      "/me",
      "/notes",
      "/notes/{id}",
      "/responses",
      "/responses/{id}",
      "/responses/{id}/cancel",
    ]);
  });
});
