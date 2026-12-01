import { hostname } from "node:os";
import { createPostgresTenancy } from "@wwa/adapters";
import { createSimulatedModel, DEFAULT_TOOLS, runOnce } from "@wwa/core";

/**
 * Trabalhador das execuções duráveis (spec 010). Pega execuções com aluguel, roda o kernel e grava cada passo no diário; se este
 * processo morrer, outro trabalhador retoma pelo diário depois que o aluguel vence. Usa só o papel da aplicação (sem BYPASSRLS).
 */
const env = process.env;
const appUrl = env.APP_DATABASE_URL ?? "postgres://wwa_api:wwa_api@localhost:5433/wwa";
const leaseSeconds = Number(env.WWA_WORKER_LEASE_SECONDS ?? 30);
const pollMs = Number(env.WWA_WORKER_POLL_MS ?? 500);
const concurrency = Math.max(1, Number(env.WWA_WORKER_CONCURRENCY ?? 4));
const worker = `${hostname()}:${process.pid}`;
const log = (entry: Record<string, unknown>) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), worker, ...entry }));

const tenancy = createPostgresTenancy(appUrl, { max: concurrency + 2 });
const deps = {
  queue: tenancy.store.runs,
  models: [createSimulatedModel()],
  tools: DEFAULT_TOOLS,
  worker,
  leaseSeconds,
  log,
};

let running = true;
async function loop(slot: number) {
  while (running) {
    try {
      const worked = await runOnce(deps);
      if (!worked) await new Promise((resolve) => setTimeout(resolve, pollMs));
    } catch (error) {
      log({ level: "error", msg: "rodada do trabalhador falhou", slot, error: String(error) });
      await new Promise((resolve) => setTimeout(resolve, pollMs * 4));
    }
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    // Para de pegar trabalho novo; o que estiver rodando é retomado por outro trabalhador quando o aluguel vencer.
    running = false;
    log({ level: "info", msg: "parando", signal });
    setTimeout(() => process.exit(0), 200).unref();
  });
}

log({ level: "info", msg: "trabalhador pronto", leaseSeconds, concurrency });
await Promise.all(Array.from({ length: concurrency }, (_, i) => loop(i)));
await tenancy.close();
