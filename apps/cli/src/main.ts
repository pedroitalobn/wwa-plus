import { createWwaClient } from "@wwa/sdk";
import { run } from "./run.ts";

const code = await run(process.argv.slice(2), {
  out: (text) => console.log(text),
  err: (text) => console.error(text),
  env: process.env,
  createClient: (baseUrl, selection) =>
    createWwaClient(selection === undefined ? { baseUrl } : { baseUrl, selection: () => selection }),
});
process.exitCode = code;
