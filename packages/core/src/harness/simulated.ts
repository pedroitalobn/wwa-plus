import type { ModelProvider } from "./types.ts";

/**
 * Modelo simulado (doc 06 F5, sandbox): determinístico, sem rede e sem custo. Lê da tarefa quantos passos dar ("5 passos") e quanto
 * esperar em cada um ("2 segundos"); a cada turno pede a ferramenta `wait` até completar e então responde. Serve para testar agentes,
 * fluxos e a durabilidade das execuções sem chave de provedor.
 */
export function createSimulatedModel(): ModelProvider {
  return {
    id: "simulated",
    async complete({ messages }) {
      const task = messages.find((m) => m.role === "user")?.content ?? "";
      const steps = Math.min(Math.max(Number(/(\d+)\s*passos?/i.exec(task)?.[1] ?? 3), 1), 20);
      const seconds = Math.min(Math.max(Number(/(\d+(?:\.\d+)?)\s*segundos?/i.exec(task)?.[1] ?? 1), 0), 30);
      const done = messages.filter((m) => m.role === "tool").length;
      const usage = { inputTokens: messages.reduce((n, m) => n + m.content.length, 0), outputTokens: 12 };
      if (done >= steps) {
        return { turn: { type: "final", text: `Concluí os ${steps} passos.` }, usage };
      }
      const step = done + 1;
      return {
        turn: {
          type: "tools",
          text: `Passo ${step} de ${steps}.`,
          calls: [{ id: `passo-${step}`, name: "wait", arguments: { seconds, step } }],
        },
        usage,
      };
    },
  };
}
