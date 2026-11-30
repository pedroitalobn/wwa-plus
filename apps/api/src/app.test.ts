import type { HealthPort } from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const app = createApp({ ports: [up("database"), up("messaging")], config: { version: "1.2.3", environment: "test" } });
const client = createWwaClient({ baseUrl: "http://api.test", fetch: (request) => Promise.resolve(app.fetch(request)) });

describe("API", () => {
  it("responde o status pelo contrato", async () => {
    const status = await client.system.status();
    expect(status.name).toBe("wwa-plus");
    expect(status.version).toBe("1.2.3");
    expect(status.environment).toBe("test");
    expect(status.overall).toBe("ok");
    expect(status.dependencies.map((d) => d.kind)).toEqual(["database", "messaging"]);
  });
  it("responde /health", async () => {
    const response = await app.request("/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
  it("devolve 404 fora das rotas", async () => {
    expect((await app.request("/rpc/nao-existe", { method: "POST" })).status).toBe(404);
  });
});
