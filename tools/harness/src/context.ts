export const ROOT_LIMIT = 500;
export const AREA_LIMIT = 150;
export const RULE_LIMIT = 80;

export interface ContextFinding {
  readonly path: string;
  readonly problem: string;
  readonly fix: string;
}

const lineCount = (content: string) => content.replace(/\n$/, "").split("\n").length;

/** Arquivo de instruções (AGENTS.md): o da raiz até 500 linhas, os de área até 150 (FR-027). */
export function checkAgentsFile(path: string, content: string): ContextFinding[] {
  const limit = path === "AGENTS.md" ? ROOT_LIMIT : AREA_LIMIT;
  const lines = lineCount(content);
  const findings: ContextFinding[] = [];
  if (lines > limit) {
    findings.push({
      path,
      problem: `${lines} linhas (limite ${limit})`,
      fix: "mova detalhes para docs/, uma regra em .claude/rules/ ou um exemplo em examples/ e deixe só o essencial",
    });
  }
  if (!/^# /m.test(content)) {
    findings.push({
      path,
      problem: "sem título",
      fix: "comece com '# <área>' dizendo a que parte do código se aplica",
    });
  }
  return findings;
}

/** Regra por área em .claude/rules: precisa de `paths:` no cabeçalho e ser curta. */
export function checkRuleFile(path: string, content: string): ContextFinding[] {
  const findings: ContextFinding[] = [];
  const header = /^---\n([\s\S]*?)\n---\n/.exec(content);
  if (header === null || !/^paths:/m.test(header[1] ?? "")) {
    findings.push({
      path,
      problem: "sem cabeçalho com paths:",
      fix: 'abra o arquivo com ---\\npaths:\\n  - "pasta/**"\\n--- para a regra só carregar onde vale',
    });
  }
  const lines = lineCount(content);
  if (lines > RULE_LIMIT) {
    findings.push({
      path,
      problem: `${lines} linhas (limite ${RULE_LIMIT})`,
      fix: "divida em regras menores por pasta",
    });
  }
  return findings;
}
