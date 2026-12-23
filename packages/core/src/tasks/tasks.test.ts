import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createAgent, decideApproval, listApprovals } from "../harness/programs.ts";
import { type RunnerDeps, runOnce } from "../harness/runner.ts";
import { createSimulatedModel } from "../harness/simulated.ts";
import { DEFAULT_TOOLS } from "../harness/tools.ts";
import type { RunStatus } from "../harness/types.ts";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { cancelTask, createTask, readTask, TASK_INPUT_LIMIT } from "./programs.ts";
import { taskEvents, taskResponse } from "./project.ts";
import type { TaskPart, TaskResponse, TaskView } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const reasonOf = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { reason?: string }).reason : "Success";
};
const say = (text: string): TaskPart[] => [{ kind: "text", text }];

async function setup() {
  const store = createMemoryTenancyStore(DEV_SEED);
  const ctx = await ok(
    resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
  );
  const agent = await ok(
    createAgent(store, ctx, { name: "Pesquisador", instructions: "", model: "simulated/scripted" }),
  );
  const deps: RunnerDeps = {
    queue: store.runs,
    models: [createSimulatedModel()],
    tools: DEFAULT_TOOLS,
    worker: "w",
    leaseSeconds: 30,
    permits: async () => true,
  };
  const create = (text: string, previousRunId: string | null = null) =>
    createTask(store, ctx, { agentId: agent.id, previousRunId, parts: say(text), metadata: { pedido: "42" } });
  return { store, ctx, agent, deps, create };
}

/** O que estava no diário até o evento `upTo`, como quem acompanhava naquela hora veria. */
const past = (view: TaskView, upTo: number, status: RunStatus): TaskView => ({
  ...view,
  run: { ...view.run, status, finishedAt: null, events: view.run.events.slice(0, upTo) },
});

describe("tarefas da API (spec 107)", () => {
  it("os eventos só crescem no fim: acompanhar ao vivo e reler depois dão a mesma sequência", async () => {
    const { store, ctx, deps, create } = await setup();
    const { runId } = await ok(create("Faça 2 passos de 0 segundos"));
    await runOnce(deps);
    const view = await ok(readTask(store, ctx, runId));
    const all = taskEvents(view);
    for (let i = 0; i < view.run.events.length; i += 1) {
      const then = taskEvents(past(view, i, "running"));
      expect(then).toEqual(all.slice(0, then.length));
    }
    expect(all.map((e) => e.sequence_number)).toEqual(all.map((_, i) => i));
    expect(all.at(-1)).toMatchObject({ type: "response.completed", response: { metadata: { pedido: "42" } } });
    expect(taskResponse(view).output.map((i) => i.type)).toEqual([
      "message",
      "mcp_call",
      "message",
      "mcp_call",
      "message",
    ]);
  });

  it("ação sem desfazer: para em approval_required e, depois da decisão, a mesma resposta continua dali", async () => {
    const { store, ctx, deps, create } = await setup();
    const { runId } = await ok(create('Envie um e-mail para cliente@exemplo.com com o assunto "Boleto"'));
    await runOnce(deps);
    const waiting = await ok(readTask(store, ctx, runId));
    expect(taskResponse(waiting)).toMatchObject({
      status: "incomplete",
      incomplete_details: { reason: "approval_required" },
      completed_at: null,
    });
    expect(taskResponse(waiting).output.at(-1)).toMatchObject({ type: "mcp_approval_request", name: "send_email" });
    const before = taskEvents(waiting);
    expect(before.at(-1)?.type).toBe("response.incomplete");

    const [approval] = await ok(listApprovals(store, ctx));
    await ok(decideApproval(store, ctx, { id: approval?.id ?? "", decision: "refused" }));
    await runOnce(deps);
    const after = taskEvents(await ok(readTask(store, ctx, runId)));
    expect(after.slice(0, before.length - 1)).toEqual(before.slice(0, -1));
    expect(after[before.length - 1]?.type).toBe("response.in_progress");
    const call = (after.at(-1) as unknown as { response: TaskResponse }).response.output.find(
      (i) => i.type === "mcp_call",
    );
    expect(call).toMatchObject({ status: "failed", output: null });
  });

  it("continuar: só a mais recente, só depois de terminar, e de um agente só", async () => {
    const { store, ctx, deps, create } = await setup();
    const { runId } = await ok(create("Faça 1 passo de 0 segundos"));
    expect(await reasonOf(create("mais", runId))).toBe("previous_response_in_progress");
    await runOnce(deps);
    await ok(create("mais", runId));
    expect(await reasonOf(create("de novo", runId))).toBe("previous_response_already_continued");
    expect(await reasonOf(create("x", "nada"))).toBe("previous_response_not_found");
    const parts = say("x");
    const orphan = { agentId: null, previousRunId: null, parts, metadata: {} };
    expect(await reasonOf(createTask(store, ctx, { ...orphan, agentId: "nada" }))).toBe("agent_not_found");
  });

  it("entrada: arquivos entram no texto, vazio e grande demais são recusados", async () => {
    const { store, ctx, agent } = await setup();
    const of = (parts: TaskPart[]) =>
      createTask(store, ctx, { agentId: agent.id, previousRunId: null, parts, metadata: {} });
    const { runId } = await ok(of([...say("Leia"), { kind: "file", name: "nota.txt", content: "vence dia 10" }]));
    expect((await ok(readTask(store, ctx, runId))).run.input).toBe(
      "Leia\n\n--- nota.txt ---\nvence dia 10\n--- fim de nota.txt ---",
    );
    expect(await reasonOf(of(say("  ")))).toBe("input_empty");
    expect(await reasonOf(of(say("x".repeat(TASK_INPUT_LIMIT + 1))))).toBe("input_too_large");
    expect(await reasonOf(of([{ kind: "library", fileId: "nada" }]))).toBe("file_not_found");
  });

  it("cancelar duas vezes registra uma vez e termina como cancelled", async () => {
    const { store, ctx, create } = await setup();
    const { runId } = await ok(create("Faça 1 passo de 0 segundos"));
    await ok(cancelTask(store, ctx, runId));
    await ok(cancelTask(store, ctx, runId));
    const events = taskEvents(await ok(readTask(store, ctx, runId)));
    expect(events.at(-1)).toMatchObject({ type: "response.incomplete", response: { status: "cancelled" } });
    const audit = await store.inTenant(ctx, (tx) => tx.listAudit(50));
    expect(audit.filter((a) => a.action === "run.cancel_requested")).toHaveLength(1);
  });
});
