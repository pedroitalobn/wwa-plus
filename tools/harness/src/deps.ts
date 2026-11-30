export interface DepFinding {
  readonly path: string;
  readonly dependency: string;
  readonly specifier: string;
  readonly problem: string;
  readonly fix: string;
}

const FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;
const URL_LIKE = /^(?:https?:|git(?:\+[a-z]+)?:|github:|gitlab:|bitbucket:|file:|link:|[\w.-]+\/[\w.-]+(?:#.*)?$)/;

/** Problema de um especificador, ou `null` se ele é fixável pelo lockfile (FR-016). */
export function specifierProblem(specifier: string): string | null {
  const s = specifier.trim();
  if (s.startsWith("workspace:") || s.startsWith("catalog:")) return null;
  if (s === "" || s === "*" || s === "x") return "versão solta (qualquer versão)";
  if (s === "latest" || s === "next") return "etiqueta móvel em vez de versão";
  if (URL_LIKE.test(s)) return "URL, caminho ou repositório em vez de versão do registro";
  if (/^[<>]=?\s*\d/.test(s) && !s.includes(" ")) return "faixa aberta sem limite superior";
  return null;
}

/** Confere os especificadores de um `package.json`. */
export function checkDeps(path: string, manifest: unknown): DepFinding[] {
  const findings: DepFinding[] = [];
  const m = (typeof manifest === "object" && manifest !== null ? manifest : {}) as Record<string, unknown>;
  for (const field of FIELDS) {
    const deps = m[field];
    if (typeof deps !== "object" || deps === null) continue;
    for (const [dependency, value] of Object.entries(deps as Record<string, unknown>)) {
      const specifier = String(value);
      const problem = specifierProblem(specifier);
      if (problem !== null) {
        findings.push({
          path,
          dependency,
          specifier,
          problem,
          fix: `use uma versão do registro (ex.: "^1.2.3") ou "workspace:*" para pacotes do monorepo, e rode pnpm install`,
        });
      }
    }
  }
  return findings;
}
