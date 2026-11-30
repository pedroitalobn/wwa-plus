import { describe, expect, it } from "vitest";
import { checkFeatures, removedIds } from "./features.ts";

const ok = { id: "E1-001", category: "E1", description: "x", steps: ["abrir"], passes: false };

describe("checkFeatures", () => {
  it("aceita uma lista válida", () => {
    expect(checkFeatures([ok])).toEqual({ ok: true, errors: [], total: 1, passing: 0 });
  });
  it("recusa ids repetidos e itens sem passos", () => {
    const result = checkFeatures([ok, { ...ok }, { ...ok, id: "E1-002", steps: [] }]);
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(["E1-001: id repetido", "E1-002: precisa de pelo menos um passo de verificação"]);
  });
  it("recusa o que não é lista", () => {
    expect(checkFeatures({}).ok).toBe(false);
  });
});

describe("removedIds", () => {
  it("aponta features apagadas", () => {
    expect(removedIds([ok, { ...ok, id: "E1-002" }], [ok])).toEqual(["E1-002"]);
  });
});
