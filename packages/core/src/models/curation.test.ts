import { describe, expect, it } from "vitest";
import { costMicros, effortFor, pickModel, rankModels, targetOf, taskCostMicros } from "./curation.ts";
import { SIMULATED_MODELS } from "./simulated.ts";
import type { ModelClass, ModelEntry, WorkKind } from "./types.ts";

const model = (
  id: string,
  modelClass: ModelClass,
  price: [number, number],
  fits: WorkKind[] = [],
  efforts: ModelEntry["efforts"] = ["low", "medium", "high", "xhigh", "max"],
): ModelEntry => ({
  id,
  vendor: id.split("/")[0] ?? "",
  name: id,
  class: modelClass,
  price: { input: price[0], output: price[1] },
  contextTokens: 1000,
  fits,
  efforts,
  source: null,
});
const service = { area: "atendimento", work: "service" } as const;
const finance = { area: "financas", work: "analysis" } as const;
const chief = { area: "chefe", work: "operations" } as const;

describe("times de modelos (spec 131)", () => {
  it("cada time aponta classe e esforço por papel; trabalho exigente sobe a classe, menos no econômico", () => {
    expect(targetOf("economy", service)).toEqual({ class: "light", effort: "low", role: "executor" });
    expect(targetOf("balanced", service)).toEqual({ class: "light", effort: "medium", role: "executor" });
    expect(targetOf("quality", service)).toEqual({ class: "medium", effort: "high", role: "executor" });
    expect(targetOf("economy", finance).class).toBe("light");
    expect(targetOf("balanced", finance).class).toBe("medium");
    expect(targetOf("quality", finance).class).toBe("strong");
    expect(targetOf("quality", chief)).toEqual({ class: "strong", effort: "xhigh", role: "coordinator" });
  });

  it("entre os da classe, primeiro o indicado para o trabalho, depois o mais barato", () => {
    const all = [
      model("a/barato", "light", [0.1, 0.5]),
      model("b/indicado", "light", [0.3, 1.2], ["service"]),
      model("c/indicado-caro", "light", [1, 5], ["service"]),
      model("d/forte", "strong", [4, 20], ["service"]),
    ];
    const pick = pickModel("team/balanced", service, all);
    expect(pick?.entry.id).toBe("b/indicado");
    expect(pick?.reasons).toEqual(["fits_work", "cheapest_in_class"]);
    expect(pick?.effort).toBe("medium");
  });

  it("sem a classe pedida, vai para a mais próxima: para cima no Máxima, para baixo nos outros", () => {
    const around = [model("a/leve", "light", [1, 1]), model("b/forte", "strong", [9, 9])];
    expect(pickModel("team/balanced", finance, around)?.entry.id).toBe("a/leve");
    expect(pickModel("team/balanced", finance, around)?.reasons).toContain("nearest_class");
    expect(pickModel("team/quality", service, around)?.entry.id).toBe("b/forte");
  });

  it("modelo exato é ele ou nada, nunca outro no lugar", () => {
    const all = [model("a/um", "light", [1, 1])];
    expect(pickModel("a/um", service, all)?.reasons).toEqual(["chosen"]);
    expect(pickModel("b/sumiu", service, all)).toBeNull();
    expect(pickModel("team/inventado", service, all)).toBeNull();
    expect(pickModel("sem-barra", service, all)).toBeNull();
  });

  it("demonstração só entra quando não há modelo de verdade, e diz que é demonstração", () => {
    expect(pickModel("team/economy", service, SIMULATED_MODELS)?.reasons).toEqual(["demo"]);
    const mixed = [...SIMULATED_MODELS, model("a/real", "strongest", [9, 9])];
    expect(rankModels("economy", service, mixed).map((e) => e.id)).toEqual(["a/real"]);
  });

  it("team/default segue o time padrão do workspace", () => {
    expect(pickModel("team/default", service, SIMULATED_MODELS, "quality")?.entry.class).toBe("medium");
    expect(pickModel("team/default", service, SIMULATED_MODELS, "economy")?.entry.class).toBe("light");
  });

  it("esforço cai para o maior aceito abaixo do pedido; sem suporte, nulo", () => {
    const partial = model("a/x", "light", [1, 1], [], ["low", "high", "max"]);
    expect(effortFor(partial, "medium")).toBe("low");
    expect(effortFor(partial, "xhigh")).toBe("high");
    expect(effortFor(model("a/y", "light", [1, 1], [], ["high"]), "low")).toBe("high");
    expect(effortFor(model("a/z", "light", [1, 1], [], []), "high")).toBeNull();
  });

  it("custo é inteiro, arredonda para cima e usa a faixa de contexto longo", () => {
    const price = { input: 0.1, output: 0.5, long: { tokens: 100, input: 0.5, output: 2.5 } };
    expect(costMicros(price, 30, 0)).toBe(3);
    expect(costMicros(price, 1, 0)).toBe(1);
    expect(costMicros(price, 101, 2)).toBe(56);
    expect(costMicros(price, 0, 0)).toBe(0);
  });

  it("econômico custa menos que equilibrado, que custa menos que máxima", () => {
    for (const profile of [service, finance, chief]) {
      const [e, b, q] = (["economy", "balanced", "quality"] as const).map(
        (team) => pickModel(`team/${team}`, profile, SIMULATED_MODELS)?.taskCostMicros ?? 0,
      );
      expect(e).toBeLessThan(b as number);
      expect(b).toBeLessThan(q as number);
    }
    expect(taskCostMicros(model("a/x", "light", [1, 1]), "service", null)).toBeGreaterThan(0);
  });
});
