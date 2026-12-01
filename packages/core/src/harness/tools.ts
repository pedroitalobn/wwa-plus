import type { HarnessTool } from "./types.ts";

/** Ferramenta de teste: espera alguns segundos (simula trabalho longo, como uma consulta lenta). */
export const waitTool: HarnessTool = {
  spec: {
    name: "wait",
    description: "Espera alguns segundos (trabalho longo de exemplo).",
    parameters: {
      type: "object",
      properties: { seconds: { type: "number", minimum: 0, maximum: 60 }, step: { type: "integer" } },
      required: ["seconds"],
    },
  },
  run(args, signal) {
    const seconds = Math.min(Math.max(Number(args.seconds ?? 1), 0), 60);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => resolve(`passo ${String(args.step ?? "?")}: esperei ${seconds} s`),
        seconds * 1000,
      );
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new Error("interrompido"));
      });
    });
  },
};

/**
 * Ferramenta de teste: confere um item e devolve ESPERADO × VISTO (doc 28). É determinística: o mesmo item dá sempre o mesmo resultado,
 * como uma conciliação que não fecha por causa de algo que o agente não enxerga. Serve para exercitar o Supervisor (spec 043).
 */
export const checkTool: HarnessTool = {
  spec: {
    name: "check",
    description: "Confere um item e devolve o esperado e o visto.",
    parameters: { type: "object", properties: { item: { type: "string" } }, required: ["item"] },
  },
  async run(args) {
    const item = String(args.item ?? "item").slice(0, 80);
    return `FALHOU ${item} · ESPERADO diferença 0,00 · VISTO diferença 1.250,00`;
  },
};

export const DEFAULT_TOOLS: readonly HarnessTool[] = [waitTool, checkTool];
