import { describe, expect, it } from "vitest";
import { type HealthPort, overallOf, runSystemStatus } from "./status.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const down = (kind: HealthPort["kind"]): HealthPort => ({
  kind,
  check: async () => {
    throw new Error("fora");
  },
});
const slow = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: () => new Promise((r) => setTimeout(r, 500)) });
const config = { version: "0.1.0", environment: "test" as const, now: () => new Date("2026-11-30T12:00:00.000Z") };

describe("runSystemStatus", () => {
  it("fica ok quando todas as dependências respondem", async () => {
    const status = await runSystemStatus([up("database"), up("messaging")], config);
    expect(status.overall).toBe("ok");
    expect(status.dependencies.map((d) => d.state)).toEqual(["ok", "ok"]);
    expect(status.dependencies[0]?.latencyMs).toBeGreaterThanOrEqual(0);
    expect(status.checkedAt).toBe("2026-11-30T12:00:00.000Z");
  });
  it("fica degradado com uma fora e sem latência na que caiu", async () => {
    const status = await runSystemStatus([up("database"), down("messaging")], config);
    expect(status.overall).toBe("degraded");
    expect(status.dependencies[1]).toEqual({ kind: "messaging", state: "unavailable" });
  });
  it("fica fora do ar com todas fora", async () => {
    expect((await runSystemStatus([down("database"), down("messaging")], config)).overall).toBe("down");
  });
  it("trata dependência lenta como indisponível depois do tempo limite", async () => {
    const status = await runSystemStatus([slow("database"), up("messaging")], { ...config, timeoutMs: 50 });
    expect(status.dependencies[0]?.state).toBe("unavailable");
  });
});

describe("overallOf", () => {
  it("considera lista vazia como ok", () => {
    expect(overallOf([])).toBe("ok");
  });
});
