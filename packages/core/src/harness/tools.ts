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

export const DEFAULT_TOOLS: readonly HarnessTool[] = [waitTool];
