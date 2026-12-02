import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { apiFindings, cliCommands, type RouteFinding, routeFindings, routerPaths } from "./routes.ts";

/** `pnpm check:routes` (ADR 101): rotas, telas, comandos da CLI e nomes da API em inglês. */
const findings: RouteFinding[] = [];
findings.push(
  ...routeFindings("apps/web/src/router.tsx", routerPaths(readFileSync("apps/web/src/router.tsx", "utf8"))),
);
findings.push(...routeFindings("apps/cli/src/run.ts", cliCommands(readFileSync("apps/cli/src/run.ts", "utf8"))));
const screens = readdirSync("apps/web/src/routes")
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => `/${f.replace(/\.tsx$/, "")}`);
findings.push(...routeFindings("apps/web/src/routes/", screens));
for (const file of readdirSync("packages/contracts/src").filter((f) => f.endsWith(".ts") && !f.includes(".test"))) {
  const path = join("packages/contracts/src", file);
  findings.push(...apiFindings(path, readFileSync(path, "utf8")));
}

for (const f of findings)
  console.error(
    `${f.where} · rota-em-ingles · "${f.name}" tem "${f.word}" fora do vocabulário · como corrigir: use o nome em inglês (ADR 101); ` +
      "se a palavra é inglês e nova, acrescente em ROUTE_WORDS (tools/harness/src/routes.ts)",
  );
console.log(`rotas: ${screens.length} telas, roteador, CLI e contratos verificados, ${findings.length} problemas`);
if (findings.length > 0) process.exit(1);
