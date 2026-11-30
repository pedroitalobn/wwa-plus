import type { HealthPort } from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const fixed = new Date("2026-11-30T12:00:00.000Z");

function setup(version = "1.2.3") {
  const now = vi.fn(() => fixed);
  const app = createApp({ ports: [up("database"), up("messaging")], config: { version, environment: "test", now } });
  const client = createWwaClient({
    baseUrl: "http://api.test",
    fetch: (request) => Promise.resolve(app.fetch(request)),
  });
  return { app, client, now };
}

const postEcho = (app: ReturnType<typeof setup>["app"], json: unknown) =>
  app.request("/rpc/system/echo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ json }),
  });

describe("contrato system.echo", () => {
  it("devolve a mensagem com o momento do recebimento", async () => {
    const { client } = setup();
    expect(await client.system.echo({ message: "olá" })).toEqual({ message: "olá", receivedAt: fixed.toISOString() });
  });

  it.each([
    ["vazia", { message: "" }],
    ["longa demais", { message: "x".repeat(201) }],
    ["sem campo", {}],
    ["tipo errado", { message: 42 }],
  ])("recusa entrada %s com BAD_REQUEST sem chegar ao handler", async (_caso, json) => {
    const { app, now } = setup();
    const response = await postEcho(app, json);
    expect(response.status).toBe(400);
    const body = (await response.json()) as { json: { code: string; defined: boolean } };
    expect(body.json.code).toBe("BAD_REQUEST");
    expect(now).not.toHaveBeenCalled();
  });

  it("aceita 200 caracteres", async () => {
    const { app } = setup();
    expect((await postEcho(app, { message: "x".repeat(200) })).status).toBe(200);
  });
});

describe("validação de saída", () => {
  it("recusa uma resposta fora do esquema em vez de entregá-la", async () => {
    // versão vazia viola `systemStatus.version` (mínimo 1): o servidor não pode devolver isso ao cliente
    const { app } = setup("");
    const response = await app.request("/rpc/system/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(500);
    const body = (await response.json()) as { json: { code: string } };
    expect(body.json.code).toBe("INTERNAL_SERVER_ERROR");
    expect(JSON.stringify(body)).not.toContain('"version"');
  });
});
