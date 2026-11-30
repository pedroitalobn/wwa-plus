import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkDeps } from "./deps.ts";

const manifests = ["package.json"];
for (const top of ["apps", "packages", "tools"]) {
  if (!existsSync(top)) continue;
  for (const entry of readdirSync(top)) {
    const file = join(top, entry, "package.json");
    if (existsSync(file)) manifests.push(file);
  }
}

let problems = 0;
for (const file of manifests) {
  for (const f of checkDeps(file, JSON.parse(readFileSync(file, "utf8")))) {
    console.error(`${f.path} · ${f.dependency}@"${f.specifier}" · ${f.problem} · como corrigir: ${f.fix}`);
    problems += 1;
  }
}
console.log(`dependências: ${manifests.length} package.json verificados, ${problems} problemas`);
if (problems > 0) process.exit(1);
