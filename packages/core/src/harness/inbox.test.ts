import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { createConversation, getConversation, sendMessage } from "./conversations.ts";
import { listInbox, releaseConversation, replyAsPerson, takeConversation } from "./inbox.ts";
import { createAgent, getRun } from "./programs.ts";
import { runOnce } from "./runner.ts";
import { createSimulatedModel } from "./simulated.ts";
import { DEFAULT_TOOLS } from "./tools.ts";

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

describe("inbox e handoff (spec 015)", () => {
  it("assumir para o agente, mensagens ficam com a pessoa, ela responde e devolve; o agente retoma com a troca", async () => {
    const store = createMemoryTenancyStore(seed);
    const ctxOf = (userId: string) =>
      ok(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"));
    const ana = await ctxOf(DEV_IDS.ana);
    const caio = await ctxOf(CAIO);
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "w",
      leaseSeconds: 30,
    };
    const agent = await ok(
      createAgent(store, ana, { name: "Atendente", instructions: "", model: "simulated/scripted" }),
    );
    const c = await ok(createConversation(store, ana, { agentId: agent.id, title: "Cliente", delivery: "queue" }));

    const first = await ok(sendMessage(store, ana, { conversationId: c.id, body: "Faça 5 passos de 0 segundos" }));
    expect((await ok(listInbox(store, ana))).map((i) => [i.conversation.id, i.lastRun?.status])).toEqual([
      [c.id, "queued"],
    ]);

    // Assumir: o turno ativo é cancelado e a conversa fica com a Ana.
    await ok(takeConversation(store, ana, c.id));
    expect((await ok(getRun(store, ana, first.runId ?? ""))).status).toBe("canceled");
    expect(await tagOf(takeConversation(store, caio, c.id))).toBe("Conflict");
    expect(await tagOf(replyAsPerson(store, caio, { conversationId: c.id, body: "oi" }))).toBe("Conflict");
    expect(await tagOf(releaseConversation(store, caio, c.id))).toBe("Conflict");

    // Mensagens que chegam ficam com a pessoa; ela responde.
    expect(await ok(sendMessage(store, caio, { conversationId: c.id, body: "Quero falar com alguém" }))).toMatchObject({
      outcome: "held",
      runId: null,
    });
    await ok(replyAsPerson(store, ana, { conversationId: c.id, body: "Oi, aqui é a Ana. Já resolvi o seu pedido." }));
    expect(await runOnce(deps)).toBe(false);
    const view = await ok(getConversation(store, ana, c.id));
    expect(view.exchanges.map((m) => [m.kind, m.body])).toEqual([
      ["inbound", "Quero falar com alguém"],
      ["reply", "Oi, aqui é a Ana. Já resolvi o seu pedido."],
    ]);
    const item = (await ok(listInbox(store, ana)))[0];
    expect(item?.conversation.handledBy).toBe(DEV_IDS.ana);
    expect(item?.waiting).toBe(1);

    // Devolver ao agente: a próxima mensagem vira turno, e o agente vê a troca no histórico.
    await ok(releaseConversation(store, ana, c.id));
    const next = await ok(sendMessage(store, caio, { conversationId: c.id, body: "Resuma a conversa" }));
    expect(next.outcome).toBe("started");
    await runOnce(deps);
    expect((await ok(getRun(store, ana, next.runId ?? ""))).output).toBe(
      'Retomei a conversa: 1 mensagens antes; última resposta da pessoa: "Oi, aqui é a Ana. Já resolvi o seu pedido.".',
    );
  });

  it("devolver começa o primeiro da fila; conversa de outro tenant não existe", async () => {
    const store = createMemoryTenancyStore(seed);
    const ana = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
    );
    const bruno = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.bruno, via: "dev" }, DEV_IDS.suporte, "test", "agents.run"),
    );
    const agent = await ok(createAgent(store, ana, { name: "A", instructions: "", model: "simulated/scripted" }));
    const c = await ok(createConversation(store, ana, { agentId: agent.id, title: "T", delivery: "queue" }));
    await ok(sendMessage(store, ana, { conversationId: c.id, body: "Faça 1 passo de 0 segundos" }));
    await ok(sendMessage(store, ana, { conversationId: c.id, body: "Faça 2 passos de 0 segundos" }));
    await ok(takeConversation(store, ana, c.id));
    const released = await ok(releaseConversation(store, ana, c.id));
    expect(released.runId).not.toBeNull();
    expect((await ok(getConversation(store, ana, c.id))).queue).toEqual([]);
    expect(await tagOf(takeConversation(store, bruno, c.id))).toBe("NotFound");
  });
});
