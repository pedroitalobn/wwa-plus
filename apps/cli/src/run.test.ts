import type { SystemStatus, WwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { EXIT, run } from "./run.ts";

const status: SystemStatus = {
  name: "wwa-plus",
  version: "0.1.0",
  environment: "development",
  checkedAt: "2026-11-30T12:00:00.000Z",
  dependencies: [
    { kind: "database", state: "ok", latencyMs: 5 },
    { kind: "messaging", state: "unavailable" },
  ],
  overall: "degraded",
};

function harness(result: SystemStatus | Error) {
  const out: string[] = [];
  const err: string[] = [];
  const client = {
    system: { status: async () => (result instanceof Error ? Promise.reject(result) : result) },
  } as unknown as WwaClient;
  return {
    out,
    err,
    io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s), env: {}, createClient: () => client },
  };
}

describe("wwa status", () => {
  it("mostra o status traduzido e sai com 1 quando degradado", async () => {
    const h = harness(status);
    expect(await run(["status"], h.io)).toBe(EXIT.degraded);
    expect(h.out).toEqual([
      "wwa-plus 0.1.0 · Desenvolvimento",
      "Funcionando com falhas",
      "Banco de dados: Disponível · 5 ms",
      "Mensageria: Indisponível",
    ]);
  });
  it("traduz para espanhol com --lang", async () => {
    const h = harness({ ...status, overall: "ok" });
    expect(await run(["status", "--lang", "es"], h.io)).toBe(EXIT.ok);
    expect(h.out[1]).toBe("Todo funciona");
  });
  it("devolve o contrato com --json", async () => {
    const h = harness(status);
    await run(["status", "--json"], h.io);
    expect(JSON.parse(h.out.join("\n"))).toEqual(status);
  });
  it("explica o que fazer quando a API não responde e sai com 2", async () => {
    const h = harness(new Error("ECONNREFUSED"));
    expect(await run(["status", "--api", "http://localhost:1"], h.io)).toBe(EXIT.semApi);
    expect(h.err[0]).toContain("http://localhost:1");
    expect(h.err[0]).toContain("pnpm dev");
  });
  it("recusa comando desconhecido", async () => {
    const h = harness(status);
    expect(await run(["x"], h.io)).toBe(EXIT.uso);
  });
});
