import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkManifest } from "./manifests.ts";

let total = 0;
let problems = 0;
for (const [dir, kind] of [
  ["apps", "app"],
  ["packages", "package"],
] as const) {
  if (!existsSync(dir)) continue;
  for (const entry of readdirSync(dir)) {
    const file = join(dir, entry, "package.json");
    if (!existsSync(file)) continue;
    total += 1;
    for (const finding of checkManifest(file, JSON.parse(readFileSync(file, "utf8")), kind)) {
      console.error(`${finding.path} · ${finding.problem} · como corrigir: ${finding.fix}`);
      problems += 1;
    }
  }
}
console.log(`manifests: ${total} verificados, ${problems} problemas`);
if (problems > 0) process.exit(1);
