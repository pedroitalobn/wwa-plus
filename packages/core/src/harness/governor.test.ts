import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { canonicalJson, nextStep } from "./kernel.ts";
import { turnUsage } from "./pricing.ts";
import { createAgent, getRun, startRun } from "./programs.ts";
import { executeRun, runOnce } from "./runner.ts";
import { createSimulatedModel } from "./simulated.ts";
import { DEFAULT_TOOLS } from "./tools.ts";
import type { JournalEvent, RunQueue } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tagOf = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

const turn = (seq: number, id: string, args: Record<string, unknown>, costMicros = 0): JournalEvent => ({
  seq,
  kind: "model_turn",
  data: {
    turn: { type: "tools", text: "", calls: [{ id, name: "check", arguments: args }] },
    usage: { inputTokens: 0, outputTokens: 0, costMicros },
  },
});
const result = (seq: number, id: string, output: string): JournalEvent => ({
  seq,
  kind: "tool_result",
  data: { callId: id, name: "check", output },
});
const base = { instructions: "", task: "t", maxSteps: 50, undoOf: () => "one_click" as const };

describe("Supervisor e Governor no kernel (spec 043)", () => {
  it("o mesmo resultado da mesma ferramenta com os mesmos argumentos escala na segunda vez", () => {
    const once = [turn(1, "a", { item: "x", n: 1 }), result(2, "a", "FALHOU")];
    expect(nextStep({ ...base, journal: once }).action).toBe("call_model");
    // Mesmos argumentos em outra ordem de chaves contam como a mesma chamada.
    const twice = [...once, turn(3, "b", { n: 1, item: "x" }), result(4, "b", "FALHOU")];
    expect(nextStep({ ...base, journal: twice })).toEqual({
      action: "escalate",
      escalation: {
        reason: "repeated_result",
        tool: "check",
        arguments: { item: "x", n: 1 },
        result: "FALHOU",
        attempts: 2,
      },
    });
  });

  it("progresso não escala: argumentos diferentes, ou resultado diferente para os mesmos argumentos", () => {
    const journal = [
      turn(1, "a", { item: "x" }),
      result(2, "a", "FALHOU"),
      turn(3, "b", { item: "y" }),
      result(4, "b", "FALHOU"),
      turn(5, "c", { item: "x" }),
      result(6, "c", "OK"),
    ];
    expect(nextStep({ ...base, journal }).action).toBe("call_model");
  });

  it("o teto de gasto para antes do próximo turno do modelo; sem teto, segue", () => {
    const journal = [
      turn(1, "a", { i: 1 }, 600),
      result(2, "a", "r1"),
      turn(3, "b", { i: 2 }, 500),
      result(4, "b", "r2"),
    ];
    expect(nextStep({ ...base, journal, budgetMicros: 1100 })).toEqual({
      action: "escalate",
      escalation: { reason: "budget", spentMicros: 1100, budgetMicros: 1100 },
    });
    expect(nextStep({ ...base, journal, budgetMicros: 1101 }).action).toBe("call_model");
    expect(nextStep({ ...base, journal, budgetMicros: null }).action).toBe("call_model");
  });

  it("JSON canônico e preço por token", () => {
    expect(canonicalJson({ b: [1, { d: 2, c: 3 }], a: null })).toBe('{"a":null,"b":[1,{"c":3,"d":2}]}');
    expect(turnUsage("simulated/scripted", { inputTokens: 100, outputTokens: 10 })).toEqual({
      inputTokens: 100,
      outputTokens: 10,
      costMicros: 280,
    });
    expect(turnUsage("desconhecido/x", { inputTokens: 100, outputTokens: 10 }).costMicros).toBe(0);
  });
});

describe("execuções com Governor e Supervisor (spec 043)", () => {
  const clock = { now: new Date("2026-12-01T12:00:00Z") };
  const setup = async () => {
    const store = createMemoryTenancyStore(DEV_SEED, () => clock.now);
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
    );
    const agent = await ok(
      createAgent(store, ctx, { name: "Conferente", instructions: "", model: "simulated/scripted" }),
    );
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "w",
      leaseSeconds: 30,
    };
    return { store, ctx, agent, deps };
  };

  it("tarefa que repete o mesmo erro escala no segundo resultado igual, sem chamar o modelo de novo", async () => {
    const { store, ctx, agent, deps } = await setup();
    const run = await ok(
      startRun(store, ctx, { agentId: agent.id, input: "Confira a conciliação de 12/11 em 5 tentativas" }),
    );
    expect(await runOnce(deps)).toBe(true);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail.status).toBe("escalated");
    expect(detail.escalation).toMatchObject({ reason: "repeated_result", tool: "check", attempts: 2 });
    expect(detail.events.filter((e) => e.kind === "model_turn")).toHaveLength(2);
    expect(detail.spentMicros).toBeGreaterThan(0);
  });

  it("retomada decide igual: o trabalhador morre logo depois do resultado repetido e outro escala", async () => {
    const { store, ctx, agent, deps } = await setup();
    const run = await ok(startRun(store, ctx, { agentId: agent.id, input: "Confira o saldo em 5 tentativas" }));
    const dying: RunQueue = { ...store.runs, finish: async () => undefined };
    const claim = await store.runs.claim("A", 5);
    if (claim === null) throw new Error("sem execução");
    expect(await executeRun({ ...deps, queue: dying, leaseSeconds: 5 }, claim)).toBe("escalated");
    expect((await ok(getRun(store, ctx, run.id))).status).toBe("running");
    clock.now = new Date(clock.now.getTime() + 6_000); // aluguel de A vence
    expect(await runOnce(deps)).toBe(true);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail).toMatchObject({ status: "escalated", claims: 2 });
    expect(detail.events.filter((e) => e.kind === "model_turn")).toHaveLength(2);
  });

  it("teto de gasto para a tarefa longa; teto inválido é recusado", async () => {
    const { store, ctx, agent, deps } = await setup();
    const run = await ok(
      startRun(store, ctx, { agentId: agent.id, input: "Faça 20 passos de 0 segundos", budgetUsd: 0.01 }),
    );
    expect(run).toMatchObject({ budgetMicros: 10_000, spentMicros: 0 });
    expect(await runOnce(deps)).toBe(true);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail.status).toBe("escalated");
    expect(detail.escalation).toEqual({ reason: "budget", spentMicros: detail.spentMicros, budgetMicros: 10_000 });
    expect(detail.spentMicros).toBeGreaterThanOrEqual(10_000);
    expect(detail.events.filter((e) => e.kind === "tool_result").length).toBeLessThan(20);

    for (const budgetUsd of [0, -1, 1001, Number.NaN]) {
      expect(await tagOf(startRun(store, ctx, { agentId: agent.id, input: "x", budgetUsd }))).toBe("InvalidInput");
    }
  });
});
