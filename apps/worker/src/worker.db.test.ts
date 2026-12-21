import { type ChildProcess, spawn } from "node:child_process";
import { createPostgresTenancy, createTestDatabase, type TestDatabase } from "@wwa/adapters";
import { createAgent, DEV_IDS, getRun, resolveAuthorizedTenant, startRun } from "@wwa/core";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Integração da spec 010 (E3-001): o processo do trabalhador é morto (SIGKILL) no meio de uma tarefa longa; outro processo sobe e a
 * execução continua do último passo gravado até terminar, cada passo uma vez. Roda com WWA_TEST_DATABASE_URL (CI: job banco).
 */
const ADMIN_URL = process.env.WWA_TEST_DATABASE_URL;

describe.skipIf(ADMIN_URL === undefined)("trabalhador das execuções duráveis", () => {
  let db: TestDatabase;
  const children: ChildProcess[] = [];
  beforeAll(async () => {
    db = await createTestDatabase(ADMIN_URL ?? "");
  }, 120_000);
  afterAll(async () => {
    for (const c of children) c.kill("SIGKILL");
    await db?.drop();
  });

  const startWorker = () => {
    const child = spawn(process.execPath, ["src/main.ts"], {
      cwd: new URL("..", import.meta.url).pathname,
      env: {
        ...process.env,
        APP_DATABASE_URL: db.appUrl,
        WWA_WORKER_LEASE_SECONDS: "5",
        WWA_WORKER_POLL_MS: "200",
        WWA_WORKER_CONCURRENCY: "1",
      },
      stdio: "ignore",
    });
    children.push(child);
    return child;
  };
  const toolResults = async (runId: string) =>
    (
      await db.query<{ n: string }>(
        "select count(*) as n from agent_run_events where run_id = $1 and kind = 'tool_result'",
        [runId],
      )
    )[0]?.n;
  const until = async (check: () => Promise<boolean>, timeoutMs: number) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error("tempo esgotado esperando a condição");
  };

  it("matar o trabalhador no meio e subir outro: a tarefa continua do ponto em que parou e termina", async () => {
    const tenancy = createPostgresTenancy(db.appUrl);
    try {
      const ok = <A, E>(e: Effect.Effect<A, E>) => Effect.runPromise(e as Effect.Effect<A, never>);
      const ctx = await ok(
        resolveAuthorizedTenant(
          tenancy.store,
          { userId: DEV_IDS.ana, via: "dev" },
          DEV_IDS.atendimento,
          "test",
          "agents.run",
        ),
      );
      const agent = await ok(
        createAgent(tenancy.store, ctx, { name: "Tarefa longa", instructions: "", model: "simulated/scripted" }),
      );
      const run = await ok(startRun(tenancy.store, ctx, { agentId: agent.id, input: "Faça 8 passos de 0.5 segundos" }));

      const first = startWorker();
      await until(async () => Number(await toolResults(run.id)) >= 3, 20_000);
      first.kill("SIGKILL");
      const doneBefore = Number(await toolResults(run.id));
      expect(doneBefore).toBeGreaterThanOrEqual(3);
      expect(doneBefore).toBeLessThan(8);
      expect((await ok(getRun(tenancy.store, ctx, run.id))).status).toBe("running");

      startWorker();
      await until(async () => (await ok(getRun(tenancy.store, ctx, run.id))).status === "completed", 30_000);
      const detail = await ok(getRun(tenancy.store, ctx, run.id));
      expect(detail.output).toBe("Concluí os 8 passos.");
      expect(detail.claims).toBe(2);
      const steps = detail.events
        .filter((e) => e.kind === "tool_result")
        .map((e) => (e.data as { callId: string }).callId);
      expect(steps).toEqual(["passo-1", "passo-2", "passo-3", "passo-4", "passo-5", "passo-6", "passo-7", "passo-8"]);
      expect(detail.events.filter((e) => e.kind === "resumed")).toHaveLength(2);
      expect(detail.events.map((e) => e.seq)).toEqual(detail.events.map((_, i) => i + 1));
    } finally {
      await tenancy.close();
    }
  }, 60_000);
});
