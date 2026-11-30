import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { catalogs, DEFAULT_LOCALE } from "../../../packages/i18n/src/index.ts";
import { compareCatalogs, findHardcodedTexts } from "./i18n-check.ts";

const ROOT = process.cwd();
/** Código de interface (telas do web, do desktop e componentes compartilhados). */
const UI_DIRS = ["apps/web/src", "apps/desktop/src/renderer", "apps/admin/src", "apps/mobile/src", "packages/ui/src"];

function walk(dir: string, files: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (entry.endsWith(".tsx") && !/\.test\.tsx$/.test(entry)) files.push(full);
  }
}

const files: string[] = [];
for (const dir of UI_DIRS) if (existsSync(dir)) walk(join(ROOT, dir), files);

let problems = 0;
for (const full of files) {
  const file = relative(ROOT, full).split(sep).join("/");
  for (const f of findHardcodedTexts(file, readFileSync(full, "utf8"))) {
    console.error(`${f.file}:${f.line} · ${f.problem}: "${f.text}" · como corrigir: ${f.fix}`);
    problems += 1;
  }
}
const keyFindings = compareCatalogs(DEFAULT_LOCALE, catalogs);
for (const f of keyFindings) {
  console.error(`packages/i18n/src/catalog.${f.locale}.ts · ${f.key} · ${f.problem} · como corrigir: ${f.fix}`);
  problems += 1;
}
console.log(
  `i18n: ${files.length} arquivos de interface e ${Object.keys(catalogs).length} catálogos verificados, ${problems} problemas`,
);
if (problems > 0) process.exit(1);
