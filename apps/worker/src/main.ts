import { hostname } from "node:os";
import {
  createLocalSecretBox,
  createModelGateway,
  createPostgresTenancy,
  createRemoteMcpGateway,
  parseEndpoints,
} from "@wwa/adapters";
import {
  advanceWorkflows,
  authorize,
  type ClaimedRun,
  createReceiptSigner,
  createRunAccess,
  createSimulatedModel,
  DEFAULT_TOOLS,
  DEV_RECEIPTS_SEED,
  fireDueRoutines,
  fireDueWorkflows,
  type Permission,
  runOnce,
} from "@wwa/core";
import { Effect } from "effect";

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

// Chave dos recibos assinados (spec 111): semente Ed25519 de 32 bytes em base64. Em produção é obrigatória; fora dela, a de desenvolvimento.
const seedText = env.WWA_RECEIPTS_SEED;
if (seedText === undefined && env.WWA_ENV === "production") {
  log({ level: "error", msg: "WWA_RECEIPTS_SEED é obrigatória em produção (32 bytes em base64)" });
  process.exit(1);
}
const seed = seedText === undefined ? DEV_RECEIPTS_SEED : new Uint8Array(Buffer.from(seedText, "base64"));
const receipts = await createReceiptSigner(seed);
if (seedText === undefined)
  log({ level: "warn", msg: "recibos com a chave de desenvolvimento", publicKey: receipts.publicKey });

const tenancy = createPostgresTenancy(appUrl, { max: concurrency + 2 });
// Chaves de modelo e apps de cada workspace (specs 131 e 138): o mesmo cofre da API. Sem ele, só o modelo de demonstração.
const secretsKey = env.WWA_SECRETS_KEY ?? "";
if (secretsKey === "" && env.WWA_ENV === "production") {
  log({ level: "error", msg: "WWA_SECRETS_KEY é obrigatória em produção (a mesma da API)" });
  process.exit(1);
}
const access =
  secretsKey === ""
    ? {}
    : {
        access: createRunAccess({
          queue: tenancy.store.runs,
          gateway: createModelGateway({
            env,
            shareKeys: env.WWA_SHARED_MODEL_KEYS === "true",
            ...(env.WWA_ENV === "production" ? {} : { endpoints: parseEndpoints(env.WWA_MODEL_ENDPOINTS) }),
          }),
          mcp: createRemoteMcpGateway({ allowInternal: env.WWA_ENV !== "production" }),
          box: createLocalSecretBox(secretsKey),
        }),
      };
if (secretsKey === "") log({ level: "warn", msg: "sem WWA_SECRETS_KEY: só o modelo de demonstração responde" });
const deps = {
  ...access,
  queue: tenancy.store.runs,
  models: [createSimulatedModel()],
  tools: DEFAULT_TOOLS,
  worker,
  leaseSeconds,
  log,
  receipts,
  // Cadeia de quem pediu (spec 152): a ferramenta nunca passa do direito da pessoa que começou.
  permits: async (claim: ClaimedRun, permission: string) => {
    const first = claim.requesterChain[0];
    if (first?.kind !== "person") return false;
    const result = await Effect.runPromise(
      Effect.result(
        authorize(tenancy.store, { userId: first.id, via: "dev" }, permission as Permission, {
          organizationId: claim.organizationId,
          workspaceId: claim.workspaceId,
        }),
      ),
    );
    return result._tag === "Success";
  },
};

let running = true;
async function loop(slot: number) {
  while (running) {
    try {
      // Agenda (spec 141): só o primeiro laço dispara as rotinas vencidas; cada vez dispara uma só, mesmo com vários trabalhadores.
      if (slot === 0) {
        const fired = await fireDueRoutines(deps.queue);
        if (fired > 0) log({ level: "info", msg: "rotinas disparadas", fired });
        // Workflows (spec 139): começa os do horário e cria o próximo passo de quem não tem passo aberto.
        await fireDueWorkflows(tenancy.store.workflows);
        await advanceWorkflows(tenancy.store.workflows);
      }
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

log({ level: "info", msg: "trabalhador pronto", leaseSeconds, concurrency, receiptsPublicKey: receipts.publicKey });
await Promise.all(Array.from({ length: concurrency }, (_, i) => loop(i)));
await tenancy.close();
