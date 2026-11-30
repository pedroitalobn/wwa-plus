import { describe, expect, it } from "vitest";
import { AREA_LIMIT, checkAgentsFile, checkRuleFile, ROOT_LIMIT } from "./context.ts";

const lines = (n: number) => `# Título\n${"linha\n".repeat(n - 1)}`;

describe("checkAgentsFile", () => {
  it("aceita a raiz até 500 linhas e recusa acima", () => {
    expect(checkAgentsFile("AGENTS.md", lines(ROOT_LIMIT))).toEqual([]);
    expect(checkAgentsFile("AGENTS.md", lines(ROOT_LIMIT + 1))[0]?.problem).toBe("501 linhas (limite 500)");
  });
  it("aceita área até 150 linhas e recusa acima", () => {
    expect(checkAgentsFile("packages/x/AGENTS.md", lines(AREA_LIMIT))).toEqual([]);
    expect(checkAgentsFile("packages/x/AGENTS.md", lines(AREA_LIMIT + 1))).toHaveLength(1);
  });
  it("exige título", () => {
    expect(checkAgentsFile("packages/x/AGENTS.md", "sem título\n")[0]?.problem).toBe("sem título");
  });
});

describe("checkRuleFile", () => {
  it("exige paths no cabeçalho", () => {
    expect(checkRuleFile(".claude/rules/a.md", '---\npaths:\n  - "apps/**"\n---\n\nRegra.\n')).toEqual([]);
    expect(checkRuleFile(".claude/rules/a.md", "Regra sem cabeçalho.\n")[0]?.problem).toBe("sem cabeçalho com paths:");
  });
});
