import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { brokenLinks, dirOf } from "./links.ts";

const ROOTS = ["README.md", "AGENTS.md", "progress.md", "docs", "specs"];
const files: string[] = [];
function walk(path: string): void {
  const stat = statSync(path, { throwIfNoEntry: false });
  if (!stat) return;
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path)) walk(join(path, entry));
  } else if (path.endsWith(".md")) {
    files.push(path);
  }
}
for (const root of ROOTS) walk(root);

let count = 0;
for (const file of files) {
  for (const target of brokenLinks(readFileSync(file, "utf8"), dirOf(file))) {
    console.error(`link quebrado: ${file} -> ${target}`);
    count += 1;
  }
}
console.log(`links: ${files.length} arquivos verificados, ${count} quebrados`);
if (count > 0) process.exit(1);
