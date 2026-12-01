import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { authorize } from "../authz/programs.ts";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import type { TenancyStore } from "../tenancy/types.ts";
import {
  createConversation,
  editQueuedMessage,
  getConversation,
  moveQueuedMessage,
  removeQueuedMessage,
  sendMessage,
  sendQueuedNow,
} from "./conversations.ts";
import { createAgent, getRun, listRuns, startRun } from "./programs.ts";
import { deniedOutput, executeRun, type RunnerDeps, runOnce } from "./runner.ts";
import { createSimulatedModel } from "./simulated.ts";
import { DEFAULT_TOOLS } from "./tools.ts";
import type { ClaimedRun } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tagOf = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const seed = {
  ...DEV_SEED,
  users: [...DEV_SEED.users, { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" }],
  organizations: DEV_SEED.organizations.map((o) =>
    o.id === DEV_IDS.alfaVarejo ? { ...o, members: [...o.members, CAIO] } : o,
  ),
};

/** O direito de quem começou a cadeia, como no trabalhador. */
const permitsFrom = (store: TenancyStore) => async (claim: ClaimedRun, permission: string) => {
  const first = claim.requesterChain[0];
  if (first?.kind !== "person") return false;
  const r = await Effect.runPromise(
    Effect.result(
      authorize(store, { userId: first.id, via: "dev" }, permission as never, {
        organizationId: claim.organizationId,
        workspaceId: claim.workspaceId,
      }),
    ),
  );
  return r._tag === "Success";
};

async function setup() {
  const store = createMemoryTenancyStore(seed);
  const ctxOf = (userId: string) =>
    ok(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"));
  const ana = await ctxOf(DEV_IDS.ana);
  const caio = await ctxOf(CAIO);
  const agent = await ok(
    createAgent(store, ana, { name: "Pesquisador", instructions: "", model: "simulated/scripted" }),
  );
  const deps: RunnerDeps = {
    queue: store.runs,
    models: [createSimulatedModel()],
    tools: DEFAULT_TOOLS,
    worker: "w",
    leaseSeconds: 30,
    permits: permitsFrom(store),
  };
  return { store, ana, caio, agent, deps };
}

describe("fila de mensagens da conversa (spec 152)", () => {
  it("com o agente ocupado as mensagens vão para a fila; editar, reordenar, apagar; o fim do turno começa o próximo", async () => {
    const { store, ana, agent, deps } = await setup();
    const c = await ok(createConversation(store, ana, { agentId: agent.id, title: "Relatório", delivery: "queue" }));
    const first = await ok(sendMessage(store, ana, { conversationId: c.id, body: "Faça 2 passos de 0 segundos" }));
    expect(first).toMatchObject({ outcome: "started", reason: null });
    const a = await ok(sendMessage(store, ana, { conversationId: c.id, body: "Faça 1 passo de 0 segundos" }));
    const b = await ok(sendMessage(store, ana, { conversationId: c.id, body: "Faça 3 passos de 0 segundos" }));
    const x = await ok(sendMessage(store, ana, { conversationId: c.id, body: "apagar esta" }));
    expect([a.outcome, b.outcome]).toEqual(["queued", "queued"]);
    await ok(moveQueuedMessage(store, ana, { id: b.messageId ?? "", direction: "up" }));
    await ok(editQueuedMessage(store, ana, { id: a.messageId ?? "", body: "Faça 4 passos de 0 segundos" }));
    await ok(removeQueuedMessage(store, ana, x.messageId ?? ""));
    expect((await ok(getConversation(store, ana, c.id))).queue.map((m) => m.body)).toEqual([
      "Faça 3 passos de 0 segundos",
      "Faça 4 passos de 0 segundos",
    ]);

    await runOnce(deps);
    let view = await ok(getConversation(store, ana, c.id));
    expect(view.runs.map((r) => [r.input, r.status])).toEqual([
      ["Faça 2 passos de 0 segundos", "completed"],
      ["Faça 3 passos de 0 segundos", "queued"],
    ]);
    expect(view.queue.map((m) => m.body)).toEqual(["Faça 4 passos de 0 segundos"]);
    // Mensagem que já saiu da fila não se edita mais.
    expect(await tagOf(editQueuedMessage(store, ana, { id: b.messageId ?? "", body: "x" }))).toBe("Conflict");

    // O próximo turno leva o histórico da conversa.
    const claim = await store.runs.claim("w", 30);
    expect(claim?.history).toEqual([{ input: "Faça 2 passos de 0 segundos", output: "Concluí os 2 passos." }]);
    if (claim === null) return;
    await executeRun(deps, claim);
    await runOnce(deps);
    view = await ok(getConversation(store, ana, c.id));
    expect(view.runs.map((r) => r.status)).toEqual(["completed", "completed", "completed"]);
    expect(view.queue).toEqual([]);
  });

  it("direcionar: a mensagem entra no turno em andamento e o agente a considera no passo seguinte", async () => {
    const { store, ana, agent, deps } = await setup();
    const c = await ok(createConversation(store, ana, { agentId: agent.id, title: "Longa", delivery: "steer" }));
    const started = await ok(sendMessage(store, ana, { conversationId: c.id, body: "Faça 5 passos de 0 segundos" }));
    const queued = await ok(sendMessage(store, ana, { conversationId: c.id, body: "pare agora" }));
    expect(queued).toMatchObject({ outcome: "queued", reason: "not_running" }); // ainda na fila do trabalhador
    const claim = await store.runs.claim("w", 30);
    if (claim === null) throw new Error("sem execução");
    expect(await ok(sendQueuedNow(store, ana, queued.messageId ?? ""))).toMatchObject({ outcome: "steered" });
    await executeRun(deps, claim);
    const run = await ok(getRun(store, ana, started.runId ?? ""));
    expect(run.output).toBe('Parei depois de 0 passos, a pedido: "pare agora".');
    expect(run.events.filter((e) => e.kind === "steer")).toHaveLength(1);
    expect((await ok(getConversation(store, ana, c.id))).queue).toEqual([]);
  });

  it("enviar agora com o turno esperando aprovação: não direciona, mostra o motivo e a mensagem fica na fila", async () => {
    const { store, ana, agent, deps } = await setup();
    const c = await ok(createConversation(store, ana, { agentId: agent.id, title: "E-mail", delivery: "queue" }));
    await ok(sendMessage(store, ana, { conversationId: c.id, body: "Envie um e-mail para a@b.co" }));
    await runOnce(deps); // sem chave de recibos: o pedido de aprovação vem antes de rodar
    const m = await ok(sendMessage(store, ana, { conversationId: c.id, body: "outra", mode: "steer" }));
    expect(m).toMatchObject({ outcome: "queued", reason: "awaiting_approval" });
    expect(await ok(sendQueuedNow(store, ana, m.messageId ?? ""))).toMatchObject({
      outcome: "queued",
      reason: "awaiting_approval",
    });
    expect((await ok(getConversation(store, ana, c.id))).queue.map((x) => x.body)).toEqual(["outra"]);
  });
});

describe("cadeia de quem pediu (spec 152)", () => {
  it("a delegação leva a cadeia; a ferramenta final roda para a Ana e é negada pelo direito do Caio", async () => {
    const { store, ana, caio, deps } = await setup();
    const a = await ok(createAgent(store, ana, { name: "Coordenador", instructions: "", model: "simulated/scripted" }));
    const b = await ok(createAgent(store, ana, { name: "Diretório", instructions: "", model: "simulated/scripted" }));
    const task = "Delegue a Diretório: Liste os membros";

    for (const [ctx, expectOk] of [
      [ana, true],
      [caio, false],
    ] as const) {
      const parent = await ok(startRun(store, ctx, { agentId: a.id, input: task }));
      await runOnce(deps);
      const child = (await ok(listRuns(store, ctx))).find((r) => r.parentRunId === parent.id);
      expect(child?.requesterChain).toEqual([
        { kind: "person", id: ctx.userId },
        { kind: "agent", id: a.id },
      ]);
      expect(child?.agentId).toBe(b.id);
      await runOnce(deps);
      const done = await ok(getRun(store, ctx, child?.id ?? ""));
      expect(done.status).toBe("completed");
      if (expectOk) expect(done.output).toContain("Membros da organização");
      else expect(done.output).toBe(deniedOutput("members.read"));
    }
  });

  it("limite de concorrência por agente: acima dele a próxima espera", async () => {
    const { store, ana, agent } = await setup();
    for (let i = 0; i < 3; i += 1)
      await ok(startRun(store, ana, { agentId: agent.id, input: "Faça 1 passo de 0 segundos" }));
    expect(await store.runs.claim("w1", 30)).not.toBeNull();
    expect(await store.runs.claim("w2", 30)).not.toBeNull();
    expect(await store.runs.claim("w3", 30)).toBeNull();
  });
});
