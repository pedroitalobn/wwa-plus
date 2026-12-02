import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createAgent, startRun } from "../harness/programs.ts";
import { runOnce } from "../harness/runner.ts";
import { createSimulatedModel } from "../harness/simulated.ts";
import { DEFAULT_TOOLS } from "../harness/tools.ts";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import { doneForMe, groupOf, memberActivity, myAgents } from "./programs.ts";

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

describe("visões de convivência (spec 134)", () => {
  it("Feito para mim mostra só o que a pessoa começou, com o fechamento e o custo; Meus agentes e a atividade por membro", async () => {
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
      createAgent(store, ana, { name: "Conciliador", instructions: "", model: "simulated/scripted" }),
    );
    expect(agent.memberId).not.toBeNull();

    await ok(
      startRun(store, ana, {
        agentId: agent.id,
        input: "Confira o caixa conciliado em 1 tentativa",
        doneWhen: { tool: "check", contains: "OK" },
      }),
    );
    await runOnce(deps);
    await ok(startRun(store, ana, { agentId: agent.id, input: "Faça 2 passos de 0 segundos" }));
    await ok(startRun(store, caio, { agentId: agent.id, input: "Pedido do Caio" }));

    const mine = await ok(doneForMe(store, ana));
    expect(mine.items.map((i) => [i.run.input, groupOf(i), i.agentName])).toEqual([
      ["Faça 2 passos de 0 segundos", "in_progress", "Conciliador"],
      ["Confira o caixa conciliado em 1 tentativa", "done", "Conciliador"],
    ]);
    expect(mine.items[1]?.run).toMatchObject({ closing: "delivered", evidence: { tool: "check" } });
    expect(mine.totals).toMatchObject({ done: 1, inProgress: 1, waiting: 0 });
    expect(mine.totals.spentMicros).toBeGreaterThan(0);
    expect((await ok(doneForMe(store, caio))).items.map((i) => i.run.input)).toEqual(["Pedido do Caio"]);

    expect(await ok(myAgents(store, ana))).toMatchObject([{ agentId: agent.id, total: 3, delivered: 1, active: 2 }]);
    expect(await ok(myAgents(store, caio))).toEqual([]);

    const activity = await ok(memberActivity(store, ana));
    expect(activity.find((a) => a.agentId === agent.id)).toMatchObject({
      kind: "agent",
      memberId: agent.memberId,
      deliveredToday: 1,
      inProgress: 2,
    });
    expect(activity.filter((a) => a.kind === "person").map((a) => a.inProgress)).toEqual(
      expect.arrayContaining([1, 1]),
    );
  });
});
