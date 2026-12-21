import { parseArgs } from "node:util";
import { runConformance } from "./index.ts";

/** `WWA_API_KEY=… pnpm check:conformance --url https://…/v1 --agent <id> [--prompt …] [--long-prompt …]`; sai com 1 se algo falha. */
const { values } = parseArgs({
  // O pnpm repassa o `--` que separa os argumentos.
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    url: { type: "string" },
    agent: { type: "string" },
    prompt: { type: "string" },
    "long-prompt": { type: "string" },
  },
});
const key = process.env.WWA_API_KEY;
if (values.url === undefined || values.agent === undefined || key === undefined) {
  console.error("uso: WWA_API_KEY=<chave com agents.run> pnpm check:conformance --url <endereço até /v1> --agent <id>");
  process.exit(2);
}
const results = await runConformance({
  baseUrl: values.url.replace(/\/$/, ""),
  key,
  agentId: values.agent,
  ...(values.prompt === undefined ? {} : { prompt: values.prompt }),
  ...(values["long-prompt"] === undefined ? {} : { longPrompt: values["long-prompt"] }),
});
for (const r of results)
  console.log(`${r.ok ? "ok  " : "ERRO"} ${r.name}${r.detail === null ? "" : `\n     ${r.detail}`}`);
const failures = results.filter((r) => !r.ok).length;
console.log(`${results.length - failures} de ${results.length} passaram`);
process.exit(failures === 0 ? 0 : 1);
