import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { nextStep } from "./kernel.ts";
import { createAgent, getRun, startRun } from "./programs.ts";
import { executeRun, runOnce } from "./runner.ts";
import { createSimulatedModel } from "./simulated.ts";
import { type HarnessTool, LeaseLost, type RunQueue } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};

/** Ferramenta instantânea que conta quantas vezes rodou. */
function countingTool() {
  const calls: number[] = [];
  const tool: HarnessTool = {
    spec: { name: "wait", description: "", parameters: {}, undo: "one_click" },
    run: async (args) => {
      calls.push(Number(args.step));
      return `passo ${String(args.step)} feito`;
    },
  };
  return { tool, calls };
}

describe("kernel do harness (spec 010)", () => {
  it("decide o próximo passo só pelo diário", () => {
    const base = { instructions: "", task: "3 passos", maxSteps: 50, undoOf: () => "one_click" as const };
    expect(nextStep({ ...base, journal: [] }).action).toBe("call_model");
    const turn = { type: "tools" as const, text: "", calls: [{ id: "c1", name: "wait", arguments: {} }] };
    expect(nextStep({ ...base, journal: [{ seq: 1, kind: "model_turn", data: { turn } }] })).toEqual({
      action: "run_tools",
      calls: turn.calls,
    });
    expect(
      nextStep({
        ...base,
        journal: [
          { seq: 1, kind: "model_turn", data: { turn } },
          { seq: 2, kind: "tool_result", data: { callId: "c1", name: "wait", output: "ok" } },
        ],
      }).action,
    ).toBe("call_model");
    expect(
      nextStep({ ...base, journal: [{ seq: 1, kind: "model_turn", data: { turn: { type: "final", text: "fim" } } }] }),
    ).toEqual({ action: "finish", output: "fim", closing: "needs_review", evidence: null });
    expect(
      nextStep({
        ...base,
        maxSteps: 1,
        journal: [
          { seq: 1, kind: "model_turn", data: { turn } },
          { seq: 2, kind: "tool_result", data: { callId: "c1", name: "wait", output: "" } },
        ],
      }).action,
    ).toBe("fail");
  });
});

describe("execução durável (spec 010)", () => {
  it("o trabalhador morre no meio; outro retoma do último passo e termina sem repetir passos", async () => {
    let clock = new Date("2026-12-01T12:00:00Z");
    const store = createMemoryTenancyStore(DEV_SEED, () => clock);
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "notes.read"),
    );
    const agent = await ok(createAgent(store, ctx, { name: "Longo", instructions: "", model: "simulated/scripted" }));
    const run = await ok(startRun(store, ctx, { agentId: agent.id, input: "Faça 5 passos de 0 segundos" }));
    const { tool, calls } = countingTool();
    const models = [createSimulatedModel()];

    // Trabalhador A: "morre" depois de gravar 2 resultados (para de gravar e não termina a execução).
    let appends = 0;
    const dying: RunQueue = {
      ...store.runs,
      append: async (id, token, kind, data) => {
        if (kind === "tool_result" && appends >= 2) throw new Error("processo morreu");
        if (kind === "tool_result") appends += 1;
        return store.runs.append(id, token, kind, data);
      },
      finish: async () => undefined,
    };
    const claimA = await store.runs.claim("A", 30);
    expect(claimA).not.toBeNull();
    if (claimA === null) return;
    await executeRun({ queue: dying, models, tools: [tool], worker: "A", leaseSeconds: 30 }, claimA);
    expect(calls).toEqual([1, 2, 3]); // o terceiro rodou mas não chegou a ser gravado

    // Antes do aluguel vencer ninguém pega; depois, B retoma e termina.
    expect(await store.runs.claim("B", 30)).toBeNull();
    clock = new Date(clock.getTime() + 31_000);
    expect(await runOnce({ queue: store.runs, models, tools: [tool], worker: "B", leaseSeconds: 30 })).toBe(true);
    expect(calls).toEqual([1, 2, 3, 3, 4, 5]); // o passo 3 roda de novo (pelo menos uma vez); 1 e 2 não

    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail).toMatchObject({ status: "completed", output: "Concluí os 5 passos.", claims: 2 });
    const results = detail.events
      .filter((e) => e.kind === "tool_result")
      .map((e) => (e.data as { callId: string }).callId);
    expect(results).toEqual(["passo-1", "passo-2", "passo-3", "passo-4", "passo-5"]);
    expect(detail.events.map((e) => e.seq)).toEqual(detail.events.map((_, i) => i + 1));
    expect(detail.events.filter((e) => e.kind === "resumed")).toHaveLength(2);

    // O trabalhador A, com o token antigo, é recusado (fencing).
    await expect(store.runs.append(run.id, claimA.token, "tool_result", {})).rejects.toBeInstanceOf(LeaseLost);
  });
});
