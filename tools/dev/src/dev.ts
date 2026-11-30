import { spawn, spawnSync } from "node:child_process";
import { hasDisplay, MIN_NODE, nodeIsSupported } from "./env.ts";
import { compose, dockerIsRunning, loadEnv, portIsFree, t } from "./shared.ts";

const semServicos = process.argv.includes("--sem-servicos");

if (!nodeIsSupported(process.version)) {
  console.error(t("dev.erro.node", { minimo: MIN_NODE, atual: process.version }));
  process.exit(1);
}

const env = loadEnv();
const apiPort = Number(env.WWA_API_PORT);
const webPort = Number(env.WWA_WEB_PORT);

for (const [port, servico, variavel] of [
  [apiPort, "API", "WWA_API_PORT"],
  [webPort, "web", "WWA_WEB_PORT"],
] as const) {
  if (!(await portIsFree(port))) {
    console.error(t("dev.erro.porta", { porta: port, servico, variavel }));
    process.exit(1);
  }
}

if (semServicos) {
  console.log(t("dev.info.semServicos"));
} else {
  if (!dockerIsRunning()) {
    console.error(t("dev.erro.docker"));
    process.exit(1);
  }
  console.log(t("dev.info.servicos"));
  if (compose(["up", "-d", "--wait"]) !== 0) process.exit(1);
  // Banco pronto: aplica migrações e a semente de desenvolvimento (idempotentes).
  for (const task of ["db:migrate", "db:seed"]) {
    if (spawnSync("pnpm", ["-s", task], { stdio: "inherit", env: process.env }).status !== 0) process.exit(1);
  }
}

const filters = ["--filter=@wwa/app-api", "--filter=@wwa/app-web"];
if (hasDisplay(process.platform, process.env)) filters.push("--filter=@wwa/app-desktop");
else console.log(t("dev.info.semTela"));

console.log(t("dev.info.pronto", { api: `http://localhost:${apiPort}`, web: `http://localhost:${webPort}` }));
const child = spawn("pnpm", ["exec", "turbo", "run", "dev", ...filters], { stdio: "inherit", env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
