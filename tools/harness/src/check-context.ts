import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { type ContextFinding, checkAgentsFile, checkRuleFile } from "./context.ts";

const ROOT = process.cwd();
const SKIP = new Set(["node_modules", ".git", "dist", "out", ".turbo", ".specify"]);

function findAgents(dir: string, found: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    if (lstatSync(full).isSymbolicLink()) continue;
    if (statSync(full).isDirectory()) findAgents(full, found);
    else if (entry === "AGENTS.md") found.push(full);
  }
}

const rel = (full: string) => relative(ROOT, full).split(sep).join("/");
const findings: ContextFinding[] = [];
const agents: string[] = [];
findAgents(ROOT, agents);
for (const full of agents) findings.push(...checkAgentsFile(rel(full), readFileSync(full, "utf8")));

const rulesDir = join(ROOT, ".claude", "rules");
const rules = existsSync(rulesDir) ? readdirSync(rulesDir).filter((f) => f.endsWith(".md")) : [];
for (const file of rules)
  findings.push(...checkRuleFile(`.claude/rules/${file}`, readFileSync(join(rulesDir, file), "utf8")));

for (const f of findings) console.error(`${f.path} · ${f.problem} · como corrigir: ${f.fix}`);
console.log(`contexto: ${agents.length} AGENTS.md e ${rules.length} regras verificados, ${findings.length} problemas`);
if (findings.length > 0) process.exit(1);
