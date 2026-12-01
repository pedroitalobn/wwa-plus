import type { HarnessTool } from "./types.ts";

/** Ferramenta de teste: espera alguns segundos (simula trabalho longo, como uma consulta lenta). */
export const waitTool: HarnessTool = {
  spec: {
    name: "wait",
    description: "Espera alguns segundos (trabalho longo de exemplo).",
    undo: "one_click",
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
    undo: "one_click",
    parameters: { type: "object", properties: { item: { type: "string" } }, required: ["item"] },
  },
  async run(args) {
    const item = String(args.item ?? "item").slice(0, 80);
    // Item já conciliado confere; o resto falha sempre igual (spec 110 usa os dois casos).
    if (/conciliad[oa]/i.test(item)) return `OK ${item} · ESPERADO diferença 0,00 · VISTO diferença 0,00`;
    return `FALHOU ${item} · ESPERADO diferença 0,00 · VISTO diferença 1.250,00`;
  },
};

/**
 * Ferramenta de teste sem desfazer (spec 111): "envia" um e-mail a um cliente. Não sai nada do sistema (é simulada), mas conta como ação
 * com efeito: só roda com a assinatura de uma pessoa e gera recibo.
 */
export const sendEmailTool: HarnessTool = {
  spec: {
    name: "send_email",
    description: "Envia um e-mail a um cliente (simulado).",
    parameters: {
      type: "object",
      properties: { to: { type: "string" }, subject: { type: "string" } },
      required: ["to", "subject"],
    },
    undo: "none",
  },
  async run(args) {
    return `e-mail "${String(args.subject ?? "")}" enviado para ${String(args.to ?? "")} (simulado)`;
  },
};

export const DEFAULT_TOOLS: readonly HarnessTool[] = [waitTool, checkTool, sendEmailTool];
