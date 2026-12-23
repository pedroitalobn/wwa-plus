import { describe, expect, it } from "vitest";
import { modelUsage } from "./programs.ts";
import type { ModelUsageRow } from "./types.ts";

const row = (runId: string, agentId: string, model: string | null, spentMicros: number, answered = model) =>
  ({
    runId,
    agentId,
    model,
    answered,
    turns: 1,
    inputTokens: 100,
    outputTokens: 10,
    spentMicros,
  }) satisfies ModelUsageRow;

describe("uso de modelos por fornecedor e modelo (spec 142)", () => {
  it("soma por fornecedor com a parte de cada agente, do que mais custa ao que menos custa", () => {
    const { byVendor } = modelUsage([
      row("r1", "a", "alfa/um", 5),
      row("r2", "b", "beta/dois", 30),
      row("r3", "b", "alfa/um", 7),
    ]);
    expect(byVendor.map((v) => [v.vendor, v.runs, v.spentMicros])).toEqual([
      ["beta", 1, 30],
      ["alfa", 2, 12],
    ]);
    expect(byVendor[1]?.agents.map((a) => [a.agentId, a.inputTokens, a.spentMicros])).toEqual([
      ["b", 100, 7],
      ["a", 100, 5],
    ]);
  });

  it("execução com dois modelos do mesmo fornecedor conta uma vez nele e uma vez em cada modelo", () => {
    const { byVendor, byModel } = modelUsage([row("r1", "a", "alfa/um", 5), row("r1", "a", "alfa/dois", 1)]);
    expect(byVendor).toMatchObject([{ vendor: "alfa", runs: 1, turns: 2, agents: [{ runs: 1 }] }]);
    expect(byModel.map((m) => [m.model, m.runs])).toEqual([
      ["alfa/um", 1],
      ["alfa/dois", 1],
    ]);
  });

  it("guarda que outro modelo respondeu e não atribui a ninguém o turno sem modelo registrado", () => {
    const { byVendor, byModel } = modelUsage([
      row("r1", "a", "alfa/um", 5, "alfa-reserva"),
      row("r2", "a", null, 0, null),
    ]);
    expect(byModel).toMatchObject([
      { vendor: "alfa", model: "alfa/um", answered: "alfa-reserva" },
      { vendor: "unknown", model: "unknown", answered: null },
    ]);
    expect(byVendor.map((v) => v.vendor)).toEqual(["alfa", "unknown"]);
  });
});
