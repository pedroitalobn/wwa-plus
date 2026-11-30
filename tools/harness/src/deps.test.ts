import { describe, expect, it } from "vitest";
import { checkDeps, specifierProblem } from "./deps.ts";

describe("specifierProblem", () => {
  it.each([
    "*",
    "",
    "latest",
    "next",
    "x",
    "https://x.dev/a.tgz",
    "git+https://github.com/a/b",
    "github:a/b",
    "a/b",
    "file:../x",
    ">=1.0.0",
  ])("recusa %j", (s) => {
    expect(specifierProblem(s)).not.toBeNull();
  });
  it.each(["^1.2.3", "~1.2.3", "1.2.3", "workspace:*", "catalog:", ">=1.0.0 <2.0.0", "npm:@x/y@^1.0.0"])(
    "aceita %j",
    (s) => {
      expect(specifierProblem(s)).toBeNull();
    },
  );
});

describe("checkDeps", () => {
  it("aponta o arquivo, a dependência e a correção", () => {
    const findings = checkDeps("apps/x/package.json", {
      dependencies: { zod: "^4.0.0", solto: "*" },
      devDependencies: { movel: "latest" },
    });
    expect(findings.map((f) => [f.dependency, f.specifier])).toEqual([
      ["solto", "*"],
      ["movel", "latest"],
    ]);
    expect(findings[0]?.fix).toContain("workspace:*");
  });
});
