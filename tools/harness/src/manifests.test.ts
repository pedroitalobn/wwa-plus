import { describe, expect, it } from "vitest";
import { checkManifest } from "./manifests.ts";

const ok = {
  name: "@wwa/core",
  description: "Domínio e portas do WWA+",
  wwa: { owner: "nucleo-plataforma", kind: "package" },
};

describe("checkManifest", () => {
  it("aceita um manifest completo", () => {
    expect(checkManifest("p", ok, "package")).toEqual([]);
  });
  it("aponta propósito e dono faltando, com correção", () => {
    const findings = checkManifest("p", { name: "@wwa/core" }, "package");
    expect(findings.map((f) => f.problem)).toEqual([
      "falta o propósito em uma linha",
      "falta o dono (wwa.owner)",
      'wwa.kind deveria ser "package"',
    ]);
    expect(findings.every((f) => f.fix.length > 0)).toBe(true);
  });
  it("exige o prefixo de app", () => {
    expect(checkManifest("p", { ...ok, wwa: { owner: "frente-web", kind: "app" } }, "app")[0]?.problem).toBe(
      "nome precisa começar com @wwa/app-",
    );
  });
});
