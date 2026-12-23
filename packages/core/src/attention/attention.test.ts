import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createConversation, sendMessage } from "../harness/conversations.ts";
import { takeConversation } from "../harness/inbox.ts";
import { createAgent, decideApproval, setAgentReview, startRun } from "../harness/programs.ts";
import { createReceiptSigner, DEV_RECEIPTS_SEED } from "../harness/receipts.ts";
import { runOnce } from "../harness/runner.ts";
import { createSimulatedModel } from "../harness/simulated.ts";
import { DEFAULT_TOOLS } from "../harness/tools.ts";
import { decideProposal, getMap } from "../map/programs.ts";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { ATTENTION_DAYS, attention, markSeen } from "./programs.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const CAIO = "00000000-0000-4000-8000-00000000cccc";
const seed = {
  ...DEV_SEED,
  users: [...DEV_SEED.users, { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" }],
  organizations: DEV_SEED.organizations.map((o) =>
    o.id === DEV_IDS.alfaVarejo ? { ...o, members: [...o.members, CAIO] } : o,
  ),
};

async function setup() {
  const store = createMemoryTenancyStore(seed);
  const ctxOf = (userId: string, environment: "test" | "live" = "test") =>
    ok(resolveAuthorizedTenant(store, { userId, via: "dev" }, DEV_IDS.atendimento, environment, "agents.run"));
  const ana = await ctxOf(DEV_IDS.ana);
  const caio = await ctxOf(CAIO);
  const deps = {
    queue: store.runs,
    models: [createSimulatedModel()],
    tools: DEFAULT_TOOLS,
    worker: "w",
    leaseSeconds: 30,
    receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
  };
  const drain = async () => {
    for (let i = 0; i < 30; i++) await runOnce(deps);
  };
  const agent = await ok(createAgent(store, ana, { name: "Bia", instructions: "", model: "simulated/scripted" }));
  const kinds = async (ctx = ana, decides = true) => (await ok(attention(store, ctx, decides))).map((i) => i.kind);
  return { store, ctxOf, ana, caio, drain, agent, kinds };
}
const STUCK = { input: "Confira o caixa em 20 tentativas", doneWhen: { tool: "check", contains: "OK" } };

describe("fila de atenção (spec 135)", () => {
  it("aprovação só chega a quem decide e some para todos quando alguém resolve", async () => {
    const t = await setup();
    await ok(startRun(t.store, t.caio, { agentId: t.agent.id, input: "Envie o e-mail de cobrança para a@b.com" }));
    await t.drain();
    const [item] = await ok(attention(t.store, t.ana, true));
    if (item?.kind !== "approval") throw new Error("esperava uma aprovação");
    expect(item).toMatchObject({ agentName: "Bia", approval: { tool: "send_email" } });
    expect(await t.kinds(t.caio, false)).toEqual([]);
    expect(await t.kinds(await t.ctxOf(DEV_IDS.ana, "live"))).toEqual([]);
    await ok(decideApproval(t.store, t.caio, { id: item.approval.id, decision: "refused" }));
    expect(await t.kinds()).toEqual([]);
  });

  it("tarefa travada chega a quem pediu e ao responsável; 'já vi' vale só para quem marcou; vence depois do prazo", async () => {
    const t = await setup();
    const run = await ok(startRun(t.store, t.caio, { agentId: t.agent.id, ...STUCK }));
    await t.drain();
    const [mine] = await ok(attention(t.store, t.caio, false));
    expect(mine).toMatchObject({ kind: "failure", reason: "repeated_result", runId: run.id, task: STUCK.input });
    expect(await t.kinds()).toEqual(["failure"]);
    await ok(markSeen(t.store, t.caio, run.id));
    await ok(markSeen(t.store, t.caio, run.id));
    expect(await t.kinds(t.caio, false)).toEqual([]);
    expect(await t.kinds()).toEqual(["failure"]);
    const later = new Date(Date.now() + (ATTENTION_DAYS + 1) * 86_400_000);
    expect(await ok(attention(t.store, t.ana, true, later))).toEqual([]);
    for (const id of ["x", "00000000-0000-4000-8000-00000000dead"])
      await expect(ok(markSeen(t.store, t.ana, id))).rejects.toThrow("NotFound");
    await expect(ok(markSeen(t.store, await t.ctxOf(DEV_IDS.ana, "live"), run.id))).rejects.toThrow("NotFound");
  });

  it("na conversa, o que travou sai quando ela segue ou alguém assume; mensagem esperando chega a quem assumiu", async () => {
    const t = await setup();
    const c = await ok(
      createConversation(t.store, t.caio, { agentId: t.agent.id, title: "Cliente", delivery: "queue" }),
    );
    // A mensagem seguinte tira da fila o que travou, sem ninguém marcar nada.
    const say = (body: string) => ok(sendMessage(t.store, t.caio, { conversationId: c.id, body }));
    await say(STUCK.input);
    await t.drain();
    expect(await t.kinds()).toEqual(["failure"]);
    await say("Faça 1 passo de 0 segundos");
    await t.drain();
    expect(await t.kinds()).toEqual([]);
    await say(STUCK.input);
    await t.drain();
    expect(await t.kinds()).toEqual(["failure"]);
    await ok(takeConversation(t.store, t.ana, c.id));
    expect(await t.kinds(t.caio, false)).toEqual([]);
    await say("Alguém aí?");
    expect(await ok(attention(t.store, t.ana, true))).toMatchObject([
      { kind: "message", conversationId: c.id, title: "Cliente", waiting: 1 },
    ]);
    expect(await t.kinds(t.caio, false)).toEqual([]);
  });

  it("entrega que os revisores não aprovaram e proposta do mapa entram; a resposta comum não; a ordem é a da fila", async () => {
    const t = await setup();
    await ok(startRun(t.store, t.ana, { agentId: t.agent.id, input: "Escreva uma proposta para a Loja Azul" }));
    await t.drain();
    expect(await t.kinds()).toEqual([]);
    await ok(setAgentReview(t.store, t.ana, { agentId: t.agent.id, reviewDeliveries: true }));
    await ok(startRun(t.store, t.ana, { agentId: t.agent.id, input: "Escreva uma proposta para a Loja Azul" }));
    await t.drain();
    await ok(setAgentReview(t.store, t.ana, { agentId: t.agent.id, reviewDeliveries: false }));
    await ok(
      startRun(t.store, t.ana, {
        agentId: t.agent.id,
        input: "Registre no mapa: contrato C-1 -> é do -> cliente Padaria",
      }),
    );
    await ok(startRun(t.store, t.ana, { agentId: t.agent.id, ...STUCK }));
    await ok(startRun(t.store, t.ana, { agentId: t.agent.id, input: "Envie o e-mail de cobrança para a@b.com" }));
    await t.drain();
    expect(await t.kinds()).toEqual(["approval", "failure", "check", "map"]);
    expect((await ok(attention(t.store, t.ana, true))).at(-1)).toMatchObject({ count: 1 });
    expect(await t.kinds(t.ana, false)).toEqual(["failure", "check"]);
    const link = (await ok(getMap(t.store, t.ana))).links.find((l) => l.status === "proposed");
    await ok(decideProposal(t.store, t.ana, { kind: "link", id: link?.id ?? "", decision: "accepted" }));
    expect(await t.kinds()).toEqual(["approval", "failure", "check"]);
  });
});
