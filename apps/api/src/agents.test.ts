import { ORPCError } from "@orpc/client";
import { AREAS } from "@wwa/agents-render";
import { agentArea } from "@wwa/contracts";
import {
  AGENT_AREAS,
  createMemoryTenancyStore,
  createReceiptSigner,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_IDS,
  DEV_RECEIPTS_SEED,
  DEV_SEED,
  executeRun,
  type HealthPort,
  type IdentityResolver,
  runOnce,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === DEV_IDS.ana || hint === DEV_IDS.bruno ? { userId: hint, via: "dev" } : null;
  },
};

function setup(receiptsPublicKey?: string) {
  const store = createMemoryTenancyStore(DEV_SEED);
  const app = createApp({
    ...(receiptsPublicKey ? { receiptsPublicKey } : {}),
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store, identities, devIdentities: null },
  });
  const client = (devUserId: string, workspaceId: string) =>
    createWwaClient({
      baseUrl: "http://api.test",
      fetch: (r) => Promise.resolve(app.fetch(r)),
      selection: () => ({ devUserId, workspaceId, environment: "test" }),
    });
  return { store, ana: client(DEV_IDS.ana, DEV_IDS.atendimento), bruno: client(DEV_IDS.bruno, DEV_IDS.suporte) };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("agentes e execuções pela API (spec 010)", () => {
  it("cria agente, põe execução na fila, o trabalhador executa e o diário aparece; outro tenant não vê", async () => {
    const { store, ana, bruno } = setup();
    const listed = await ana.agents.list();
    expect(listed).toEqual({
      agents: [],
      models: [
        "team/default",
        "team/economy",
        "team/balanced",
        "team/quality",
        "simulated/light",
        "simulated/medium",
        "simulated/strong",
        "simulated/scripted",
      ],
      connections: [],
      tools: [
        { name: "wait", undo: "one_click" },
        { name: "check", undo: "one_click" },
        { name: "send_email", undo: "none" },
        { name: "delegate", undo: "one_click" },
        { name: "split_work", undo: "one_click" },
        { name: "list_members", undo: "one_click" },
        { name: "table_read", undo: "one_click" },
        { name: "table_insert", undo: "cleanup" },
        { name: "table_update", undo: "cleanup" },
        { name: "remember", undo: "one_click" },
        { name: "map_propose", undo: "one_click" },
        { name: "file_read", undo: "one_click" },
        { name: "save_file", undo: "one_click" },
        { name: "artifact_write", undo: "one_click" },
        { name: "app_write", undo: "one_click" },
        { name: "brain_search", undo: "one_click" },
        { name: "flag_knowledge", undo: "one_click" },
      ],
    });
    const agent = await ana.agents.create({
      name: "Pesquisador",
      instructions: "Seja breve.",
      model: "simulated/scripted",
    });
    const run = await ana.runs.start({ agentId: agent.id, input: "Faça 2 passos de 0 segundos" });
    expect(run).toMatchObject({ status: "queued", claims: 0, output: null });

    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    expect(await runOnce(deps)).toBe(true);
    const detail = await ana.runs.get({ id: run.id });
    expect(detail).toMatchObject({ status: "completed", output: "Concluí os 2 passos.", claims: 1 });
    expect(detail.events.filter((e) => e.kind === "tool_result")).toHaveLength(2);
    expect((await ana.runs.list()).map((r) => r.id)).toEqual([run.id]);

    expect(await codeOf(bruno.runs.get({ id: run.id }))).toBe("NOT_FOUND");
    expect(await codeOf(bruno.runs.start({ agentId: agent.id, input: "oi" }))).toBe("NOT_FOUND");
    expect(await bruno.runs.list()).toEqual([]);
  });

  it("área do agente (spec 119): padrão Atendimento, escolhida ao criar; a lista do contrato é a do núcleo e a do renderer", async () => {
    const { ana } = setup();
    expect(agentArea.options).toEqual([...AGENT_AREAS]);
    expect(agentArea.options).toEqual([...AREAS]);
    expect((await ana.agents.create({ name: "Sem área", instructions: "", model: "simulated/scripted" })).area).toBe(
      "atendimento",
    );
    const finance = await ana.agents.create({
      name: "Caixa",
      instructions: "",
      model: "simulated/scripted",
      area: "financas",
    });
    expect(finance.area).toBe("financas");
    expect((await ana.agents.list()).agents.find((a) => a.id === finance.id)?.area).toBe("financas");
    expect(
      await codeOf(
        ana.agents.create({ name: "X", instructions: "", model: "simulated/scripted", area: "nave" as "financas" }),
      ),
    ).toBe("BAD_REQUEST");
  });

  it("time ao vivo (spec 125): delegação e aprovação viram linhas; o modo TV não traz conteúdo", async () => {
    const { store, ana } = setup();
    const chefe = await ana.agents.create({
      name: "Chefe",
      instructions: "",
      model: "simulated/scripted",
      area: "chefe",
    });
    const caixa = await ana.agents.create({
      name: "Caixa",
      instructions: "",
      model: "simulated/scripted",
      area: "financas",
    });
    await ana.runs.start({ agentId: chefe.id, input: "Delegue a Caixa: Faça 2 passos de 0 segundos" });
    await ana.runs.start({ agentId: caixa.id, input: "Envie o e-mail de cobrança para a@b.co" });
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    for (let i = 0; i < 4; i++) await runOnce(deps);

    const live = await ana.live.team();
    expect(live.redacted).toBe(false);
    const kinds = live.edges.map((e) => `${e.kind}:${e.from.id}>${e.to.id}`);
    expect(kinds).toContain(`delegation:${chefe.id}>${caixa.id}`);
    expect(kinds).toContain(`request:${DEV_IDS.ana}>${chefe.id}`);
    expect(kinds).toContain(`approval:${caixa.id}>${DEV_IDS.ana}`);
    expect(live.agents.find((a) => a.agentId === caixa.id)).toMatchObject({
      status: "awaiting_approval",
      area: "financas",
    });
    expect(live.people.find((p) => p.userId === DEV_IDS.ana)?.name).toBe("Ana Alfa");
    expect(live.indicators.waitingApprovals).toBe(1);

    const tv = await ana.live.tv();
    expect(tv.redacted).toBe(true);
    expect(tv.agents.every((a) => a.task === null)).toBe(true);
    expect(tv.people.find((p) => p.userId === DEV_IDS.ana)?.name).toBe("AA");
    expect(JSON.stringify(tv)).not.toContain("cobrança");
  });

  it("cancelar na fila encerra sem o trabalhador pegar", async () => {
    const { store, ana } = setup();
    const agent = await ana.agents.create({ name: "A", instructions: "", model: "simulated/scripted" });
    const run = await ana.runs.start({ agentId: agent.id, input: "Faça 3 passos" });
    expect(await ana.runs.cancel({ id: run.id })).toEqual({ id: run.id });
    expect((await ana.runs.get({ id: run.id })).status).toBe("canceled");
    expect(await store.runs.claim("t", 5)).toBeNull();
  });

  it("entrada inválida: BAD_REQUEST no contrato ou no núcleo; id inexistente: NOT_FOUND", async () => {
    const { ana } = setup();
    expect(await codeOf(ana.agents.create({ name: "", instructions: "", model: "simulated/scripted" }))).toBe(
      "BAD_REQUEST",
    );
    expect(await codeOf(ana.agents.create({ name: "X", instructions: "", model: "openai/gpt-x" }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.runs.start({ agentId: "00000000-0000-4000-8000-0000000f0000", input: " " }))).toBe(
      "BAD_REQUEST",
    );
    expect(
      await codeOf(ana.runs.start({ agentId: "00000000-0000-4000-8000-0000000f0000", input: "Faça 1 passo" })),
    ).toBe("NOT_FOUND");
    expect(await codeOf(ana.runs.get({ id: "nao-e-uuid" }))).toBe("NOT_FOUND");
  });

  it("Governor e Supervisor (spec 043): teto e resultado repetido escalam; teto fora da faixa é BAD_REQUEST", async () => {
    const { store, ana } = setup();
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    const agent = await ana.agents.create({ name: "Conferente", instructions: "", model: "simulated/scripted" });

    const capped = await ana.runs.start({ agentId: agent.id, input: "Faça 20 passos de 0 segundos", budgetUsd: 0.01 });
    expect(capped).toMatchObject({ budgetMicros: 10_000, spentMicros: 0, escalation: null });
    await runOnce(deps);
    const stopped = await ana.runs.get({ id: capped.id });
    expect(stopped.status).toBe("escalated");
    expect(stopped.escalation).toEqual({ reason: "budget", spentMicros: stopped.spentMicros, budgetMicros: 10_000 });

    const loop = await ana.runs.start({ agentId: agent.id, input: "Confira o saldo em 4 tentativas" });
    await runOnce(deps);
    expect(await ana.runs.get({ id: loop.id })).toMatchObject({
      status: "escalated",
      escalation: { reason: "repeated_result", tool: "check", attempts: 2 },
    });

    for (const budgetUsd of [0, -1, 1001]) {
      expect(await codeOf(ana.runs.start({ agentId: agent.id, input: "x", budgetUsd }))).toBe("BAD_REQUEST");
    }
  });

  it("portão (spec 111): pedido pela API, decisão só com agents.manage, recibo conferido; recusar não roda", async () => {
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    const { store, ana, bruno } = setup(receipts.publicKey);
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
      receipts,
    };
    const agent = await ana.agents.create({ name: "Cobrança", instructions: "", model: "simulated/scripted" });
    const run = await ana.runs.start({
      agentId: agent.id,
      input: "Envie o e-mail de cobrança para cliente@exemplo.com",
    });
    await runOnce(deps);
    expect((await ana.runs.get({ id: run.id })).status).toBe("awaiting_approval");
    const [pending] = await ana.approvals.list();
    expect(pending).toMatchObject({ runId: run.id, tool: "send_email", arguments: { to: "cliente@exemplo.com" } });
    if (pending === undefined) return;

    expect(await bruno.approvals.list()).toEqual([]);
    expect(await codeOf(bruno.approvals.decide({ id: pending.id, decision: "approved" }))).toBe("NOT_FOUND");
    expect(await codeOf(ana.approvals.decide({ id: pending.id, decision: "talvez" as "approved" }))).toBe(
      "BAD_REQUEST",
    );

    expect(await ana.approvals.decide({ id: pending.id, decision: "approved" })).toEqual({
      id: pending.id,
      decision: "approved",
    });
    expect(await codeOf(ana.approvals.decide({ id: pending.id, decision: "refused" }))).toBe("CONFLICT");
    await runOnce(deps);
    const done = await ana.runs.get({ id: run.id });
    expect(done.status).toBe("completed");
    const receipt = done.events.find((e) => e.kind === "receipt");
    expect(receipt?.verified).toBe(true);
    expect(done.events.filter((e) => e.kind !== "receipt").every((e) => e.verified === null)).toBe(true);

    const refused = await ana.runs.start({ agentId: agent.id, input: "Envie um e-mail para a@b.co" });
    await runOnce(deps);
    const [second] = await ana.approvals.list();
    if (second === undefined) throw new Error("sem pedido");
    await ana.approvals.decide({ id: second.id, decision: "refused" });
    await runOnce(deps);
    const r = await ana.runs.get({ id: refused.id });
    expect(r).toMatchObject({ status: "completed", output: "Não enviei: a pessoa recusou o envio." });
    expect(r.events.some((e) => e.kind === "receipt")).toBe(false);
  });

  it("contrato de tarefa (spec 110): ENTREGUE com evidência, PRECISA CONFERIR sem critério, BLOQUEADO na falha repetida", async () => {
    const { store, ana } = setup();
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    const agent = await ana.agents.create({ name: "Conciliador", instructions: "", model: "simulated/scripted" });
    const doneWhen = { tool: "check", contains: "OK" };

    const delivered = await ana.runs.start({
      agentId: agent.id,
      input: "Confira o caixa conciliado em 1 tentativa",
      doneWhen,
    });
    expect(delivered).toMatchObject({ doneWhen, closing: null, evidence: null });
    await runOnce(deps);
    const d = await ana.runs.get({ id: delivered.id });
    expect(d).toMatchObject({ status: "completed", closing: "delivered", evidence: { tool: "check" } });

    const loose = await ana.runs.start({ agentId: agent.id, input: "Faça 1 passo de 0 segundos" });
    await runOnce(deps);
    expect(await ana.runs.get({ id: loose.id })).toMatchObject({ closing: "needs_review", evidence: null });

    const blocked = await ana.runs.start({ agentId: agent.id, input: "Faça 1 passo de 0 segundos", doneWhen });
    await runOnce(deps);
    expect(await ana.runs.get({ id: blocked.id })).toMatchObject({
      status: "escalated",
      closing: "blocked",
      escalation: { reason: "verification_failed", attempts: 2 },
    });

    for (const bad of [
      { tool: "check", contains: " " },
      { tool: "inexistente", contains: "x" },
    ]) {
      expect(await codeOf(ana.runs.start({ agentId: agent.id, input: "x", doneWhen: bad }))).toBe("BAD_REQUEST");
    }
  });

  it("conversas e fila (spec 152): enfileirar, reordenar, enviar agora e o próximo turno; outro tenant não vê", async () => {
    const { store, ana, bruno } = setup();
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    const agent = await ana.agents.create({ name: "Analista", instructions: "", model: "simulated/scripted" });
    const c = await ana.conversations.create({ agentId: agent.id, title: "Relatório", delivery: "queue" });
    expect(await ana.conversations.list({ agentId: agent.id })).toEqual([c]);

    const first = await ana.conversations.send({ conversationId: c.id, body: "Faça 5 passos de 0 segundos" });
    expect(first).toMatchObject({ outcome: "started", reason: null });
    const a = await ana.conversations.send({ conversationId: c.id, body: "Faça 1 passo de 0 segundos" });
    const b = await ana.conversations.send({ conversationId: c.id, body: "pare agora", mode: "steer" });
    expect(b).toMatchObject({ outcome: "queued", reason: "not_running" });
    await ana.conversations.moveMessage({ id: b.messageId ?? "", direction: "up" });
    expect((await ana.conversations.get({ id: c.id })).queue.map((m) => m.body)).toEqual([
      "pare agora",
      "Faça 1 passo de 0 segundos",
    ]);

    const claim = await store.runs.claim("t", 5);
    if (claim === null) throw new Error("sem execução");
    expect(await ana.conversations.sendNow({ id: b.messageId ?? "" })).toMatchObject({ outcome: "steered" });
    await executeRun(deps, claim);
    const view = await ana.conversations.get({ id: c.id });
    expect(view.runs.map((r) => [r.output, r.status])).toEqual([
      ['Parei depois de 0 passos, a pedido: "pare agora".', "completed"],
      [null, "queued"],
    ]);
    expect(view.runs[0]?.requesterChain).toEqual([{ kind: "person", id: DEV_IDS.ana }]);
    expect(view.queue).toEqual([]);
    expect(a.messageId).not.toBeNull();

    expect(await codeOf(bruno.conversations.get({ id: c.id }))).toBe("NOT_FOUND");
    expect(await codeOf(bruno.conversations.send({ conversationId: c.id, body: "oi" }))).toBe("NOT_FOUND");
    expect(await codeOf(ana.conversations.send({ conversationId: c.id, body: " " }))).toBe("BAD_REQUEST");
    expect(await codeOf(ana.conversations.editMessage({ id: a.messageId ?? "", body: "x" }))).toBe("CONFLICT");
  });

  it("inbox (spec 015): assumir, responder como pessoa e devolver; outro tenant não alcança", async () => {
    const { store, ana, bruno } = setup();
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "t",
      leaseSeconds: 5,
    };
    const agent = await ana.agents.create({ name: "Atendente", instructions: "", model: "simulated/scripted" });
    const c = await ana.conversations.create({ agentId: agent.id, title: "Cliente", delivery: "queue" });
    const first = await ana.conversations.send({ conversationId: c.id, body: "Faça 5 passos de 0 segundos" });
    const [item] = await ana.inbox.list();
    expect(item).toMatchObject({
      conversation: { id: c.id, handledBy: null },
      lastRun: { status: "queued" },
      waiting: 0,
    });

    await ana.inbox.take({ id: c.id });
    expect((await ana.runs.get({ id: first.runId ?? "" })).status).toBe("canceled");
    expect(await ana.conversations.send({ conversationId: c.id, body: "Quero falar com alguém" })).toMatchObject({
      outcome: "held",
    });
    await ana.inbox.reply({ conversationId: c.id, body: "Aqui é a Ana." });
    const view = await ana.conversations.get({ id: c.id });
    expect(view.conversation.handledBy).toBe(DEV_IDS.ana);
    expect(view.exchanges.map((m) => [m.kind, m.body])).toEqual([
      ["inbound", "Quero falar com alguém"],
      ["reply", "Aqui é a Ana."],
    ]);

    expect(await codeOf(bruno.inbox.take({ id: c.id }))).toBe("NOT_FOUND");
    expect(await bruno.inbox.list()).toEqual([]);
    expect(await codeOf(ana.inbox.reply({ conversationId: c.id, body: " " }))).toBe("BAD_REQUEST");

    expect(await ana.inbox.release({ id: c.id })).toEqual({ id: c.id, runId: null });
    expect(await codeOf(ana.inbox.release({ id: c.id }))).toBe("CONFLICT");
    expect(await codeOf(ana.inbox.reply({ conversationId: c.id, body: "oi" }))).toBe("CONFLICT");
    const next = await ana.conversations.send({ conversationId: c.id, body: "Resuma a conversa" });
    await runOnce(deps);
    expect((await ana.runs.get({ id: next.runId ?? "" })).output).toBe(
      'Retomei a conversa: 1 mensagens antes; última resposta da pessoa: "Aqui é a Ana.".',
    );
  });
});
