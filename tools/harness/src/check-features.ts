import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { checkFeatures, type Feature, removedIds } from "./features.ts";

const file = process.argv[2] ?? "features.json";
const data: unknown = JSON.parse(readFileSync(file, "utf8"));
const result = checkFeatures(data);

let previous: Feature[] = [];
try {
  previous = JSON.parse(
    execFileSync("git", ["show", `HEAD:${file}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }),
  );
} catch {
  // Sem versão anterior no git (primeiro commit): nada a comparar.
}
const removed = Array.isArray(data) && Array.isArray(previous) ? removedIds(previous, data as Feature[]) : [];

for (const error of result.errors) console.error(`erro: ${error}`);
for (const id of removed)
  console.error(`erro: ${id} foi removida; features não podem ser apagadas, só marcadas como passando`);
console.log(`features: ${result.passing}/${result.total} passando`);
if (!result.ok || removed.length > 0) process.exit(1);
