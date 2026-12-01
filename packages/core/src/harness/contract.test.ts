import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { nextStep } from "./kernel.ts";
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

describe("contrato de tarefa no kernel (spec 110)", () => {
  const base = { instructions: "", task: "t", maxSteps: 50, undoOf: () => "one_click" as const };
  const doneWhen = { tool: "check", contains: "OK" };
  const call = (id: string): JournalEvent => ({
    seq: 1,
    kind: "model_turn",
    data: { turn: { type: "tools", text: "", calls: [{ id, name: "check", arguments: { item: id } }] } },
  });
  const result = (id: string, output: string): JournalEvent => ({
    seq: 2,
    kind: "tool_result",
    data: { callId: id, name: "check", output },
  });
  const final: JournalEvent = { seq: 3, kind: "model_turn", data: { turn: { type: "final", text: "Pronto." } } };

  it("ENTREGUE só com o resultado que satisfaz o critério anexado como evidência; sem critério, PRECISA CONFERIR", () => {
    const journal = [call("a"), result("a", "OK caixa"), final];
    expect(nextStep({ ...base, doneWhen, journal })).toEqual({
      action: "finish",
      output: "Pronto.",
      closing: "delivered",
      evidence: { tool: "check", callId: "a", output: "OK caixa" },
    });
    expect(nextStep({ ...base, journal })).toMatchObject({ action: "finish", closing: "needs_review", evidence: null });
  });

  it("o modelo diz que terminou sem cumprir: ESPERADO × VISTO volta para ele; a mesma falha duas vezes bloqueia", () => {
    const journal = [call("a"), result("a", "FALHOU caixa"), final];
    const first = nextStep({ ...base, doneWhen, journal });
    expect(first).toEqual({
      action: "verification_failed",
      expected: 'um resultado de check com "OK"',
      seen: "FALHOU caixa",
    });
    const feedback: JournalEvent = {
      seq: 4,
      kind: "verification",
      data: { passed: false, expected: 'um resultado de check com "OK"', seen: "FALHOU caixa" },
    };
    const again = nextStep({ ...base, doneWhen, journal: [...journal, feedback] });
    expect(again.action).toBe("call_model");
    if (again.action === "call_model") expect(again.messages.at(-1)?.content).toContain("VERIFICAÇÃO FALHOU");
    expect(nextStep({ ...base, doneWhen, journal: [...journal, feedback, final] })).toEqual({
      action: "escalate",
      escalation: {
        reason: "verification_failed",
        expected: 'um resultado de check com "OK"',
        seen: "FALHOU caixa",
        attempts: 2,
      },
    });
  });
});

describe("execuções com contrato (spec 110)", () => {
  const setup = async () => {
    const clock = { now: new Date("2026-12-01T12:00:00Z") };
    const store = createMemoryTenancyStore(DEV_SEED, () => clock.now);
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
    );
    const agent = await ok(
      createAgent(store, ctx, { name: "Conciliador", instructions: "", model: "simulated/scripted" }),
    );
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "w",
      leaseSeconds: 30,
    };
    return { clock, store, ctx, agent, deps };
  };
  const doneWhen = { tool: "check", contains: "OK" };

  it("conferência que passa fecha ENTREGUE com evidência; sem critério, PRECISA CONFERIR", async () => {
    const { store, ctx, agent, deps } = await setup();
    const run = await ok(
      startRun(store, ctx, { agentId: agent.id, input: "Confira o caixa conciliado em 1 tentativa", doneWhen }),
    );
    expect(run.doneWhen).toEqual(doneWhen);
    await runOnce(deps);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail).toMatchObject({ status: "completed", closing: "delivered", evidence: { tool: "check" } });
    expect(detail.evidence?.output).toContain("OK o caixa conciliado");

    const loose = await ok(startRun(store, ctx, { agentId: agent.id, input: "Faça 1 passo de 0 segundos" }));
    await runOnce(deps);
    expect(await ok(getRun(store, ctx, loose.id))).toMatchObject({ closing: "needs_review", evidence: null });
  });

  it("falha repetida da verificação fecha BLOQUEADO e escala, com o feedback no diário; a retomada decide igual", async () => {
    const { clock, store, ctx, agent, deps } = await setup();
    const run = await ok(startRun(store, ctx, { agentId: agent.id, input: "Faça 1 passo de 0 segundos", doneWhen }));
    // Primeiro trabalhador cai logo depois da primeira falha da verificação.
    const dying: RunQueue = {
      ...store.runs,
      append: async (id, token, kind, data) => {
        const seq = await store.runs.append(id, token, kind, data);
        if (kind === "verification") throw new Error("processo morreu");
        return seq;
      },
      finish: async () => undefined,
    };
    const claim = await store.runs.claim("A", 30);
    if (claim === null) throw new Error("sem execução");
    await executeRun({ ...deps, queue: dying }, claim);
    clock.now = new Date(clock.now.getTime() + 31_000);
    await runOnce(deps);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail).toMatchObject({
      status: "escalated",
      closing: "blocked",
      evidence: null,
      escalation: { reason: "verification_failed", seen: "nenhum resultado de check", attempts: 2 },
    });
    expect(detail.events.filter((e) => e.kind === "verification")).toHaveLength(1);
  });

  it("critério inválido é recusado; escalada por resultado repetido também fecha BLOQUEADO", async () => {
    const { store, ctx, agent, deps } = await setup();
    for (const bad of [
      { tool: "inexistente", contains: "x" },
      { tool: "check", contains: "  " },
    ]) {
      expect(await tagOf(startRun(store, ctx, { agentId: agent.id, input: "x", doneWhen: bad }))).toBe("InvalidInput");
    }
    const loop = await ok(
      startRun(store, ctx, { agentId: agent.id, input: "Confira o saldo em 5 tentativas", doneWhen }),
    );
    await runOnce(deps);
    expect(await ok(getRun(store, ctx, loop.id))).toMatchObject({ status: "escalated", closing: "blocked" });
  });
});
