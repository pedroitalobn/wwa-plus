import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { nextStep } from "./kernel.ts";
import { cancelRun, createAgent, decideApproval, getRun, listApprovals, startRun } from "./programs.ts";
import { createReceiptSigner, DEV_RECEIPTS_SEED, verifyReceipt } from "./receipts.ts";
import { executeRun, REFUSED_OUTPUT, runOnce } from "./runner.ts";
import { createSimulatedModel } from "./simulated.ts";
import { checkTool, waitTool } from "./tools.ts";
import type { HarnessTool, JournalEvent, RunQueue, SignedReceipt } from "./types.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tagOf = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

/** E-mail sem desfazer que conta quantas vezes "saiu". */
function emailTool() {
  const sent: string[] = [];
  const tool: HarnessTool = {
    spec: { name: "send_email", description: "", parameters: {}, undo: "none" },
    run: async (args) => {
      sent.push(String(args.to));
      return `enviado para ${String(args.to)}`;
    },
  };
  return { tool, sent };
}

describe("portão no kernel (spec 111)", () => {
  const call = { id: "e1", name: "send_email", arguments: { to: "a@b.co" } };
  const turn: JournalEvent = { seq: 1, kind: "model_turn", data: { turn: { type: "tools", text: "", calls: [call] } } };
  const base = { instructions: "", task: "t", maxSteps: 50 };
  const undoOf = (name: string) => (name === "send_email" ? "none" : "one_click") as "none" | "one_click";

  it("sem desfazer pede aprovação; aprovado roda; recusado não roda; desconhecido conta como sem desfazer", () => {
    expect(nextStep({ ...base, undoOf, journal: [turn] })).toEqual({ action: "request_approval", call });
    expect(nextStep({ ...base, undoOf: () => "none", journal: [turn] }).action).toBe("request_approval");
    expect(nextStep({ ...base, undoOf: () => "cleanup", journal: [turn] }).action).toBe("run_tools");
    const decided = (decision: "approved" | "refused"): JournalEvent => ({
      seq: 3,
      kind: "approval",
      data: { approvalId: "p1", callId: "e1", decision, decidedBy: "u1", decidedAt: "2026-12-01T12:00:00Z" },
    });
    expect(nextStep({ ...base, undoOf, journal: [turn, decided("approved")] })).toEqual({
      action: "run_tools",
      calls: [call],
    });
    expect(nextStep({ ...base, undoOf, journal: [turn, decided("refused")] })).toEqual({ action: "refuse_tool", call });

    // Rodou e não tem recibo: o próximo passo é o recibo, nunca rodar de novo.
    const ran: JournalEvent = { seq: 4, kind: "tool_result", data: { callId: "e1", name: "send_email", output: "ok" } };
    expect(nextStep({ ...base, undoOf, journal: [turn, decided("approved"), ran] })).toEqual({
      action: "issue_receipt",
      call,
      output: "ok",
      undo: "none",
      approval: { id: "p1", by: "u1" },
    });
    // Recusa não gera recibo.
    const refused: JournalEvent = {
      seq: 4,
      kind: "tool_result",
      data: { callId: "e1", name: "send_email", output: REFUSED_OUTPUT, refused: true },
    };
    expect(nextStep({ ...base, undoOf, journal: [turn, decided("refused"), refused] }).action).toBe("call_model");
  });
});

describe("recibos Ed25519 (spec 111)", () => {
  it("assina e confere offline; adulterado, outra chave ou chave trocada no recibo falham", async () => {
    const signer = await createReceiptSigner(DEV_RECEIPTS_SEED);
    const other = await createReceiptSigner(new Uint8Array(32).fill(7));
    const signed = await signer.sign({
      version: 1,
      runId: "r",
      callId: "c",
      tool: "send_email",
      undo: "none",
      argumentsSha256: "a",
      resultSha256: "b",
      approvalId: "p",
      approvedBy: "u",
      issuedAt: "2026-12-01T12:00:00.000Z",
    });
    expect(signer.publicKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await verifyReceipt(signed, signer.publicKey)).toBe(true);
    expect(await verifyReceipt({ ...signed, receipt: { ...signed.receipt, tool: "pay" } }, signer.publicKey)).toBe(
      false,
    );
    expect(await verifyReceipt(signed, other.publicKey)).toBe(false);
    const forged = await other.sign(signed.receipt);
    expect(await verifyReceipt(forged, signer.publicKey)).toBe(false);
  });
});

describe("execuções com portão (spec 111)", () => {
  const setup = async () => {
    const clock = { now: new Date("2026-12-01T12:00:00Z") };
    const store = createMemoryTenancyStore(DEV_SEED, () => clock.now);
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.manage"),
    );
    const agent = await ok(
      createAgent(store, ctx, { name: "Cobrança", instructions: "", model: "simulated/scripted" }),
    );
    const { tool, sent } = emailTool();
    const receipts = await createReceiptSigner(DEV_RECEIPTS_SEED);
    const deps = {
      queue: store.runs,
      models: [createSimulatedModel()],
      tools: [waitTool, checkTool, tool],
      worker: "w",
      leaseSeconds: 30,
      receipts,
    };
    return { clock, store, ctx, agent, sent, deps, receipts };
  };

  it("pede aprovação, nada sai; aprovar roda uma vez e gera recibo que confere", async () => {
    const { store, ctx, agent, sent, deps, receipts } = await setup();
    const run = await ok(
      startRun(store, ctx, { agentId: agent.id, input: "Envie o e-mail de cobrança para cliente@exemplo.com" }),
    );
    expect(await runOnce(deps)).toBe(true);
    expect((await ok(getRun(store, ctx, run.id))).status).toBe("awaiting_approval");
    expect(sent).toEqual([]);
    expect(await store.runs.claim("x", 30)).toBeNull(); // aguardando não volta para a fila sozinho

    const [pending] = await ok(listApprovals(store, ctx));
    expect(pending).toMatchObject({ tool: "send_email", arguments: { to: "cliente@exemplo.com" }, status: "pending" });
    if (pending === undefined) return;
    await ok(decideApproval(store, ctx, { id: pending.id, decision: "approved" }));
    expect(await tagOf(decideApproval(store, ctx, { id: pending.id, decision: "refused" }))).toBe("Conflict");
    expect(await ok(listApprovals(store, ctx))).toEqual([]);

    expect(await runOnce(deps)).toBe(true);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail).toMatchObject({ status: "completed", output: "E-mail enviado para cliente@exemplo.com." });
    expect(sent).toEqual(["cliente@exemplo.com"]);
    const receipt = detail.events.find((e) => e.kind === "receipt")?.data as SignedReceipt;
    expect(receipt.receipt).toMatchObject({
      runId: run.id,
      tool: "send_email",
      approvalId: pending.id,
      approvedBy: DEV_IDS.ana,
    });
    expect(await verifyReceipt(receipt, receipts.publicKey)).toBe(true);
  });

  it("recusar não roda nada e não gera recibo; o agente termina sem a ação", async () => {
    const { store, ctx, agent, sent, deps } = await setup();
    const run = await ok(
      startRun(store, ctx, { agentId: agent.id, input: "Envie um e-mail para cliente@exemplo.com" }),
    );
    await runOnce(deps);
    const [pending] = await ok(listApprovals(store, ctx));
    if (pending === undefined) throw new Error("sem pedido");
    await ok(decideApproval(store, ctx, { id: pending.id, decision: "refused" }));
    await runOnce(deps);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail).toMatchObject({ status: "completed", output: "Não enviei: a pessoa recusou o envio." });
    expect(sent).toEqual([]);
    expect(detail.events.some((e) => e.kind === "receipt")).toBe(false);
  });

  it("o trabalhador cai depois de rodar a ação e antes do recibo: quem retoma emite o recibo sem rodar de novo", async () => {
    const { clock, store, ctx, agent, sent, deps } = await setup();
    const run = await ok(startRun(store, ctx, { agentId: agent.id, input: "Envie um e-mail para c@d.co" }));
    await runOnce(deps);
    const [pending] = await ok(listApprovals(store, ctx));
    if (pending === undefined) throw new Error("sem pedido");
    await ok(decideApproval(store, ctx, { id: pending.id, decision: "approved" }));
    const dying: RunQueue = {
      ...store.runs,
      append: async (id, token, kind, data) => {
        if (kind === "receipt") throw new Error("processo morreu");
        return store.runs.append(id, token, kind, data);
      },
      finish: async () => undefined,
    };
    const claim = await store.runs.claim("A", 30);
    if (claim === null) throw new Error("sem execução");
    await executeRun({ ...deps, queue: dying }, claim);
    expect(sent).toEqual(["c@d.co"]);
    clock.now = new Date(clock.now.getTime() + 31_000);
    await runOnce(deps);
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail.status).toBe("completed");
    expect(sent).toEqual(["c@d.co"]);
    expect(detail.events.filter((e) => e.kind === "receipt")).toHaveLength(1);
  });

  it("cancelar enquanto a ação aprovada roda: o resultado e o recibo ficam no diário e nada novo começa", async () => {
    const { store, ctx, agent, sent, deps } = await setup();
    const run = await ok(startRun(store, ctx, { agentId: agent.id, input: "Envie um e-mail para g@h.co" }));
    await runOnce(deps);
    const [pending] = await ok(listApprovals(store, ctx));
    await ok(decideApproval(store, ctx, { id: pending?.id ?? "", decision: "approved" }));
    const tools = deps.tools.map((t) =>
      t.spec.name !== "send_email"
        ? t
        : {
            ...t,
            run: async (...args: Parameters<typeof t.run>) => {
              const output = await t.run(...args);
              await ok(cancelRun(store, ctx, run.id));
              return output;
            },
          },
    );
    await runOnce({ ...deps, tools });
    const detail = await ok(getRun(store, ctx, run.id));
    expect(detail.status).toBe("canceled");
    expect(sent).toEqual(["g@h.co"]);
    expect(detail.events.slice(-2).map((e) => e.kind)).toEqual(["tool_result", "receipt"]);
    expect(detail.events.filter((e) => e.kind === "model_turn")).toHaveLength(1);
  });

  it("cancelar aguardando aprovação encerra na hora; sem chave de recibos a ação com efeito falha a execução", async () => {
    const { store, ctx, agent, sent, deps } = await setup();
    const run = await ok(startRun(store, ctx, { agentId: agent.id, input: "Envie um e-mail para c@d.co" }));
    await runOnce(deps);
    await ok(cancelRun(store, ctx, run.id));
    expect((await ok(getRun(store, ctx, run.id))).status).toBe("canceled");
    expect(await ok(listApprovals(store, ctx))).toEqual([]);

    const second = await ok(startRun(store, ctx, { agentId: agent.id, input: "Envie um e-mail para e@f.co" }));
    const { receipts: _r, ...noKey } = deps;
    await runOnce(noKey);
    const [pending] = await ok(listApprovals(store, ctx));
    if (pending === undefined) throw new Error("sem pedido");
    await ok(decideApproval(store, ctx, { id: pending.id, decision: "approved" }));
    await runOnce(noKey);
    expect(await ok(getRun(store, ctx, second.id))).toMatchObject({
      status: "failed",
      error: "trabalhador sem chave de recibos",
    });
    expect(sent).toEqual([]); // a ação não rodou sem como gerar o recibo
  });
});
