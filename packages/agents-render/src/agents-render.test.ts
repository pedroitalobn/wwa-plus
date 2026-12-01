import { describe, expect, it } from "vitest";
import {
  AGENT_STATES,
  AREA_LOOK,
  AREAS,
  agentState,
  areaOrDefault,
  areaSwatch,
  BASE_CUT,
  type Canvas2D,
  drawAgent,
  EXPRESSION_OF_STATE,
  EXPRESSIONS,
  GLYPHS,
  geometry,
  glyphAt,
  oklchToRgb,
  type RunLike,
  runState,
} from "./index.ts";

const run = (
  id: string,
  status: RunLike["status"],
  createdAt: string,
  closing: RunLike["closing"] = null,
): RunLike => ({
  id,
  status,
  closing,
  createdAt,
});

describe("áreas e cores", () => {
  it("18 áreas, cada uma com forma e cor próprias", () => {
    expect(AREAS).toHaveLength(18);
    expect(new Set(AREAS.map((a) => AREA_LOOK[a].shape)).size).toBe(18);
    expect(new Set(AREAS.map(areaSwatch)).size).toBe(18);
  });
  it("OKLCH converte para sRGB dentro da gama", () => {
    expect(oklchToRgb(1, 0, 0)).toEqual([255, 255, 255]);
    expect(oklchToRgb(0, 0, 0)).toEqual([0, 0, 0]);
    expect(areaSwatch("chefe")).toMatch(/^#[0-9a-f]{6}$/);
  });
  it("área desconhecida cai em Atendimento", () => {
    expect(areaOrDefault("vendas")).toBe("vendas");
    expect(areaOrDefault("nave-espacial")).toBe("atendimento");
    expect(areaOrDefault(null)).toBe("atendimento");
  });
});

describe("formas", () => {
  it.each(AREAS)("%s: pontos no raio, base plana, normais unitárias", (area) => {
    const g = geometry(AREA_LOOK[area].shape, 1500);
    expect(g.dots.length).toBeGreaterThan(600);
    let maxXY = 0;
    for (const d of g.dots) {
      expect(d.y).toBeLessThanOrEqual(BASE_CUT + 1e-9);
      expect(Math.hypot(d.nx, d.ny, d.nz)).toBeCloseTo(1, 5);
      maxXY = Math.max(maxXY, Math.abs(d.x), Math.abs(d.y));
    }
    // O maior alcance vira 1 antes do corte da base; depois do corte fica entre .75 e 1.
    expect(maxXY).toBeLessThanOrEqual(1 + 1e-9);
    expect(maxXY).toBeGreaterThan(0.75);
  });
  it("as silhuetas diferem entre si", () => {
    const signature = (area: (typeof AREAS)[number]) => {
      const g = geometry(AREA_LOOK[area].shape, 1500);
      const xs = g.dots.map((d) => Math.abs(d.x));
      const ys = g.dots.map((d) => d.y);
      const zs = g.dots.map((d) => Math.abs(d.z));
      const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
      return [avg(xs), Math.min(...ys), avg(zs), g.dots.length / 1500].map((v) => v.toFixed(3)).join("|");
    };
    expect(new Set(AREAS.map(signature)).size).toBe(18);
  });
});

describe("expressões", () => {
  it("12 glifos 7×7 distintos", () => {
    expect(EXPRESSIONS).toHaveLength(12);
    const keys = EXPRESSIONS.map((e) => {
      const g = GLYPHS[e];
      for (const m of [g.left, g.right]) {
        expect(m).toHaveLength(7);
        for (const row of m) expect(row).toMatch(/^[#.]{7}$/);
      }
      return [...g.left, ...g.right].join("");
    });
    expect(new Set(keys).size).toBe(12);
  });
  it("sem movimento o quadro é sempre o mesmo; Trabalhando gira com movimento", () => {
    expect(glyphAt("trabalhando", 0.3, false)).toEqual(glyphAt("trabalhando", 1.7, false));
    expect(glyphAt("trabalhando", 0, true)).not.toEqual(glyphAt("trabalhando", 0.25, true));
  });
});

describe("estado real → expressão (doc 30 §2)", () => {
  it("cada status vira o estado e a expressão da tabela", () => {
    expect(runState(run("a", "running", "1"))).toBe("trabalhando");
    expect(runState(run("a", "queued", "1"))).toBe("ouvindo");
    expect(runState(run("a", "awaiting_approval", "1"))).toBe("aguardando_voce");
    expect(runState(run("a", "running", "1"), "awaiting_approval")).toBe("combinado");
    expect(runState(run("a", "completed", "1", "delivered"))).toBe("entregou");
    expect(runState(run("a", "completed", "1", "needs_review"))).toBe("precisa_conferir");
    expect(runState(run("a", "completed", "1", "blocked"))).toBe("bloqueado");
    expect(runState(run("a", "failed", "1"))).toBe("bloqueado");
    expect(runState(run("a", "canceled", "1"))).toBe("em_pausa");
    expect(EXPRESSION_OF_STATE.aguardando_voce).toBe("atento");
    expect(EXPRESSION_OF_STATE.trabalhando).toBe("trabalhando");
    expect(EXPRESSION_OF_STATE.entregou).toBe("feliz");
    for (const s of AGENT_STATES) expect(EXPRESSIONS).toContain(EXPRESSION_OF_STATE[s]);
  });
  it("o pedido de aprovação vale mais que o trabalho; sem nada ativo vale a mais recente", () => {
    expect(agentState([]).state).toBe("em_pausa");
    const working = run("w", "running", "2026-12-01T10:00:00Z");
    const asking = run("q", "awaiting_approval", "2026-12-01T09:00:00Z");
    expect(agentState([working]).expression).toBe("trabalhando");
    expect(agentState([working, asking])).toMatchObject({
      state: "aguardando_voce",
      expression: "atento",
      run: asking,
    });
    const old = run("o", "completed", "2026-12-01T08:00:00Z", "delivered");
    const recent = run("r", "failed", "2026-12-01T11:00:00Z");
    expect(agentState([old, recent]).state).toBe("bloqueado");
    expect(agentState([asking], () => null).state).toBe("aguardando_voce");
  });
});

describe("desenho", () => {
  it("desenha corpo, visor e olhos num contexto 2D", () => {
    const calls: string[] = [];
    const gradient = { addColorStop: () => undefined };
    const ctx = {
      save: () => calls.push("save"),
      restore: () => calls.push("restore"),
      beginPath: () => undefined,
      closePath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      ellipse: () => calls.push("ellipse"),
      fill: () => calls.push("fill"),
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      fillStyle: "",
      globalAlpha: 1,
      shadowBlur: 0,
      shadowColor: "",
    } as unknown as Canvas2D;
    for (const area of AREAS) {
      drawAgent(ctx, 48, 48, 36, { area, expression: "atento", t: 1, dark: true, animate: false, sizePx: 96 });
    }
    expect(calls.filter((c) => c === "fill").length).toBeGreaterThan(18 * 6);
    expect(calls.at(-1)).toBe("restore");
  });
});
