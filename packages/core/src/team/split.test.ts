import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
  cancelRun,
  createAgent,
  decideApproval,
  getRun,
  listApprovals,
  listParts,
  startRun,
} from "../harness/programs.ts";
import { createReceiptSigner, DEV_RECEIPTS_SEED } from "../harness/receipts.ts";
import { type RunnerDeps, runOnce } from "../harness/runner.ts";
import { createSimulatedModel } from "../harness/simulated.ts";
import { DEFAULT_TOOLS } from "../harness/tools.ts";
import type { ModelProvider } from "../harness/types.ts";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => Effect.runPromise(e);
const MODEL = "chefe-teste/roteiro";

describe("o Chefe divide e junta (spec 102)", () => {
  const chief = (parts: readonly { agent: string; task: string }[], seen: string[] = []): ModelProvider => ({
    id: "chefe-teste",
    async complete({ messages, tools }) {
      seen.push(messages.find((m) => m.role === "system")?.content ?? "", tools.map((t) => t.name).join(","));
      const back = messages.findLast((m) => m.role === "tool");
      return {
        turn:
          back === undefined
            ? { type: "tools", text: "Dividindo.", calls: [{ id: "d1", name: "split_work", arguments: { parts } }] }
            : { type: "final", text: `Síntese\n${back.content}` },
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  });

  async function setup(parts: readonly { agent: string; task: string }[]) {
    const store = createMemoryTenancyStore(DEV_SEED);
    const ctx = await ok(
      resolveAuthorizedTenant(store, { userId: DEV_IDS.ana, via: "dev" }, DEV_IDS.atendimento, "test", "agents.run"),
    );
    const boss = await ok(
      createAgent(store, ctx, { name: "Chefe", instructions: "Coordene.", model: MODEL, area: "chefe" }, [MODEL]),
    );
    const make = (name: string, area: string) =>
      ok(createAgent(store, ctx, { name, instructions: "", model: "simulated/scripted", area }));
    const sales = await make("Vendas", "vendas");
    const marketing = await make("Marketing", "marketing");
    const seen: string[] = [];
    const deps: RunnerDeps = {
      queue: store.runs,
      models: [chief(parts, seen), createSimulatedModel()],
      tools: DEFAULT_TOOLS,
      worker: "w",
      leaseSeconds: 30,
      receipts: await createReceiptSigner(DEV_RECEIPTS_SEED),
    };
    const drain = async () => {
      while (await runOnce(deps));
    };
    return { store, ctx, boss, sales, marketing, deps, drain, seen };
  }

  it("espera todas as partes, mesmo com aprovação no meio, e responde com o que voltou", async () => {
    const { store, ctx, boss, sales, marketing, drain, seen } = await setup([
      { agent: "vendas", task: "Faça 1 passo de 0 segundos" },
      { agent: "Marketing", task: "Envie um e-mail para c@d.co" },
      { agent: "Jurídico", task: "Revise o contrato" },
      { agent: "Chefe", task: "Faça tudo" },
    ]);
    const run = await ok(startRun(store, ctx, { agentId: boss.id, input: "Lance a campanha", budgetUsd: 1 }));
    await drain();
    expect(seen[0]).toContain("- Vendas (área: vendas)");
    expect(seen[0]).not.toContain("- Chefe (área");
    expect(seen[1]).toContain("split_work");
    // Marketing espera a pessoa; o Chefe espera junto e ninguém o pega.
    const parts = await ok(listParts(store, ctx, run.id));
    expect(parts.map((p) => [p.agentId, p.status])).toEqual([
      [sales.id, "completed"],
      [marketing.id, "awaiting_approval"],
    ]);
    expect(parts[0]?.requesterChain).toEqual([
      { kind: "person", id: ctx.userId },
      { kind: "agent", id: boss.id },
    ]);
    // O teto do pedido é repartido entre as partes.
    expect(parts.every((p) => (p.budgetMicros ?? 0) > 0 && (p.budgetMicros ?? 0) <= 250_000)).toBe(true);
    expect((await ok(getRun(store, ctx, run.id))).status).toBe("queued");
    expect(await store.runs.claim("outro", 30)).toBeNull();

    const [pending] = await ok(listApprovals(store, ctx));
    await ok(decideApproval(store, ctx, { id: pending?.id ?? "", decision: "approved" }));
    await drain();
    const done = await ok(getRun(store, ctx, run.id));
    expect(done.status).toBe("completed");
    expect(done.output).toContain("### Vendas: PRONTO\nConcluí os 1 passos.");
    expect(done.output).toContain("### Marketing: PRONTO\nE-mail enviado");
    expect(done.output).toContain("### Jurídico: NÃO FOI FEITO");
    expect(done.output).toContain("### Chefe: NÃO FOI FEITO");
    // Uma chamada só ao modelo antes e uma depois: a retomada saiu do diário.
    expect(done.events.filter((e) => e.kind === "model_turn")).toHaveLength(2);
    expect(await ok(listParts(store, ctx, run.id))).toHaveLength(2);
  });

  it("retomar depois de uma queda não cria as partes de novo", async () => {
    const { store, ctx, boss, deps } = await setup([]);
    const run = await ok(startRun(store, ctx, { agentId: boss.id, input: "Divida" }));
    const work = [{ agent: "Vendas", task: "Faça 1 passo de 0 segundos" }];
    const first = await store.runs.claim("w1", 30);
    expect(await store.runs.split(run.id, first?.token ?? 0, "d1", work)).toBeNull();
    await expect(store.runs.append(run.id, first?.token ?? 0, "resumed", {})).rejects.toThrow();
    await runOnce(deps);
    const second = await store.runs.claim("w2", 30);
    expect(second?.runId).toBe(run.id);
    for (let i = 0; i < 2; i += 1)
      expect(await store.runs.split(run.id, second?.token ?? 0, "d1", work)).toMatchObject([
        { part: 1, agent: "Vendas", status: "completed", closing: "needs_review", output: "Concluí os 1 passos." },
      ]);
    expect(await ok(listParts(store, ctx, run.id))).toHaveLength(1);
  });

  it("uma parte que trava volta escrita para o Chefe, e o resto segue", async () => {
    const { store, ctx, boss, drain } = await setup([
      { agent: "Vendas", task: "Confira o caixa em 20 tentativas" },
      { agent: "Marketing", task: "Faça 1 passo de 0 segundos" },
    ]);
    const run = await ok(startRun(store, ctx, { agentId: boss.id, input: "Divida" }));
    await drain();
    const done = await ok(getRun(store, ctx, run.id));
    expect((await ok(listParts(store, ctx, run.id))).map((p) => p.status)).toEqual(["escalated", "completed"]);
    expect(done.status).toBe("completed");
    expect(done.output).toContain(
      "### Vendas: PAROU E PRECISA DE UMA PESSOA\nMotivo: check deu o mesmo resultado 2 vezes",
    );
    expect(done.output).toContain("### Marketing: PRONTO");
  });

  it("cancelar o pedido cancela as partes em aberto; parte cancelada volta escrita para o Chefe", async () => {
    const parts = [
      { agent: "Vendas", task: "Envie um e-mail para a@b.co" },
      { agent: "Marketing", task: "Envie um e-mail para c@d.co" },
    ];
    const { store, ctx, boss, drain } = await setup(parts);
    const run = await ok(startRun(store, ctx, { agentId: boss.id, input: "Avise todos" }));
    await drain();
    await ok(cancelRun(store, ctx, run.id));
    await drain();
    expect((await ok(getRun(store, ctx, run.id))).status).toBe("canceled");
    expect((await ok(listParts(store, ctx, run.id))).map((p) => p.status)).toEqual(["canceled", "canceled"]);

    const again = await ok(startRun(store, ctx, { agentId: boss.id, input: "Avise todos" }));
    await drain();
    for (const p of await ok(listParts(store, ctx, again.id))) await ok(cancelRun(store, ctx, p.id));
    await drain();
    const done = await ok(getRun(store, ctx, again.id));
    expect(done).toMatchObject({ status: "completed" });
    expect(done.output).toContain("### Vendas: CANCELADO\nSem resultado.");
  });

  it("só o Chefe recebe a ferramenta de dividir", async () => {
    const { store, ctx, deps, seen } = await setup([]);
    const other = await ok(
      createAgent(store, ctx, { name: "Projetos", instructions: "", model: MODEL, area: "projetos" }, [MODEL]),
    );
    await ok(startRun(store, ctx, { agentId: other.id, input: "Organize" }));
    await runOnce({ ...deps, models: deps.models }).catch(() => undefined);
    expect(seen[1]).toContain("delegate");
    expect(seen[1]).not.toContain("split_work");
    expect(seen[0]).not.toContain("## O time");
  });
});
