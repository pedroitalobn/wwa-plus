import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { checkFile, formatFinding } from "./boundaries.ts";

const ROOT = process.cwd();
const SKIP = new Set(["node_modules", "dist", "out", ".turbo", "test-results", "playwright-report"]);
const CODE = /\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/;

function walk(dir: string, files: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry) || entry.startsWith(".")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (CODE.test(entry)) files.push(full);
  }
}

const workspace = new Map<string, string>();
const files: string[] = [];
for (const top of ["apps", "packages"]) {
  if (!existsSync(top)) continue;
  for (const entry of readdirSync(top)) {
    const manifest = join(top, entry, "package.json");
    if (existsSync(manifest)) {
      const name = (JSON.parse(readFileSync(manifest, "utf8")) as { name?: string }).name;
      if (name !== undefined) workspace.set(name, `${top}/${entry}`);
    }
  }
  walk(join(ROOT, top), files);
}

let problems = 0;
for (const full of files) {
  const file = relative(ROOT, full).split(sep).join("/");
  for (const finding of checkFile(file, readFileSync(full, "utf8"), workspace)) {
    console.error(formatFinding(finding));
    problems += 1;
  }
}
console.log(`fronteiras: ${files.length} arquivos verificados, ${problems} violações`);
if (problems > 0) process.exit(1);
