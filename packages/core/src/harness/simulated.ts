import type { ModelProvider } from "./types.ts";

/**
 * Modelo simulado (doc 06 F5, sandbox): determinístico, sem rede e sem custo. Lê da tarefa quantos passos dar ("5 passos") e quanto
 * esperar em cada um ("2 segundos"); a cada turno pede a ferramenta `wait` até completar e então responde. Com "confira" na tarefa,
 * pede a ferramenta `check` sobre o mesmo item a cada tentativa ("3 tentativas"), como um agente insistindo no mesmo erro. Serve para
 * testar agentes, fluxos, a durabilidade das execuções e o Supervisor sem chave de provedor.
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
      const email =
        /envi[ae]\s+(?:o\s+|um\s+)?e-?mail\s+(?:de\s+)?(.*?)\s*para\s+([^\s,;]+@[^\s,;]+?)\.?(?:\s|$)/iu.exec(task);
      if (email !== null) {
        const last = [...messages].reverse().find((m) => m.role === "tool");
        if (last !== undefined) {
          const text = last.content.startsWith("RECUSADO")
            ? "Não enviei: a pessoa recusou o envio."
            : `E-mail enviado para ${email[2] ?? ""}.`;
          return { turn: { type: "final", text }, usage };
        }
        return {
          turn: {
            type: "tools",
            text: "Vou enviar o e-mail.",
            calls: [
              {
                id: "email-1",
                name: "send_email",
                arguments: { to: email[2] ?? "", subject: email[1]?.trim() || "Aviso" },
              },
            ],
          },
          usage,
        };
      }
      const check = /confir[ae]\s+(.+?)(?:\s+em\s+\d+\s*tentativas?|\s*[.,;]\s|\s*[.,;]?$)/iu.exec(task);
      if (check !== null) {
        const tries = Math.min(Math.max(Number(/(\d+)\s*tentativas?/i.exec(task)?.[1] ?? 3), 1), 20);
        if (done >= tries) return { turn: { type: "final", text: `Conferi ${tries} vezes.` }, usage };
        const attempt = done + 1;
        return {
          turn: {
            type: "tools",
            text: `Tentativa ${attempt} de ${tries}.`,
            calls: [{ id: `tentativa-${attempt}`, name: "check", arguments: { item: check[1]?.trim() ?? "item" } }],
          },
          usage,
        };
      }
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
