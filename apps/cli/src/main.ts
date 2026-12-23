import { createInterface } from "node:readline";
import { createWwaClient } from "@wwa/sdk";
import { fileCredentials } from "./credentials.ts";
import { run } from "./run.ts";

const code = await run(process.argv.slice(2), {
  out: (text) => console.log(text),
  err: (text) => console.error(text),
  env: process.env,
  createClient: (baseUrl, selection) =>
    createWwaClient(selection === undefined ? { baseUrl } : { baseUrl, selection: () => selection }),
  mcp: {
    fetch: globalThis.fetch,
    lines: () => createInterface({ input: process.stdin }),
    credentials: fileCredentials(process.env),
  },
});
process.exitCode = code;
