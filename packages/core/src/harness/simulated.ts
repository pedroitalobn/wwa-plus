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
      // A tarefa é a mensagem da pessoa sem origem; histórico, direcionamentos e feedback vêm marcados.
      const task = messages.find((m) => m.role === "user" && m.origin === undefined)?.content ?? "";
      const steer = [...messages].reverse().find((m) => m.role === "user" && m.origin === "steer");
      const steps = Math.min(Math.max(Number(/(\d+)\s*passos?/i.exec(task)?.[1] ?? 3), 1), 20);
      const seconds = Math.min(Math.max(Number(/(\d+(?:\.\d+)?)\s*segundos?/i.exec(task)?.[1] ?? 1), 0), 30);
      const done = messages.filter((m) => m.role === "tool").length;
      const usage = { inputTokens: messages.reduce((n, m) => n + m.content.length, 0), outputTokens: 12 };
      // Direcionamento com "pare" encerra o turno: mostra que o agente considerou a mensagem no passo seguinte.
      if (steer !== undefined && /\bpare\b/i.test(steer.content)) {
        return {
          turn: { type: "final", text: `Parei depois de ${done} passos, a pedido: "${steer.content}".` },
          usage,
        };
      }
      const lastTool = [...messages].reverse().find((m) => m.role === "tool");
      // Retomar depois do handoff (spec 015): mostra que o histórico traz a troca com a pessoa.
      if (/resuma a conversa/i.test(task)) {
        const earlier = messages.filter((m) => m.role === "user" && m.origin === "history").length;
        const human = [...messages].reverse().find((m) => m.role === "assistant" && m.content.startsWith("[pessoa] "));
        const said = human === undefined ? "nenhuma" : `"${human.content.slice("[pessoa] ".length)}"`;
        return {
          turn: {
            type: "final",
            text: `Retomei a conversa: ${earlier} mensagens antes; última resposta da pessoa: ${said}.`,
          },
          usage,
        };
      }
      const delegation = /deleg(?:ue|ar)\s+(?:a|ao|à|para)\s+([^:]+?):\s*(.+)$/iu.exec(task);
      if (delegation !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        return {
          turn: {
            type: "tools",
            text: "Vou delegar.",
            calls: [
              {
                id: "delegar-1",
                name: "delegate",
                arguments: { agent: delegation[1]?.trim(), task: delegation[2]?.trim() },
              },
            ],
          },
          usage,
        };
      }
      // "Anote na tabela Clientes: cliente=Loja X; valor=120; pago=false" (spec 151).
      const note = /anote\s+na\s+tabela\s+([^:]+?):\s*(.+)$/iu.exec(task);
      if (note !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        const values: Record<string, unknown> = {};
        for (const pair of (note[2] ?? "").split(";")) {
          const [key, ...rest] = pair.split("=");
          const raw = rest.join("=").trim();
          if (key === undefined || key.trim() === "") continue;
          values[key.trim()] = /^-?\d+(?:\.\d+)?$/.test(raw)
            ? Number(raw)
            : raw === "true"
              ? true
              : raw === "false"
                ? false
                : raw;
        }
        return {
          turn: {
            type: "tools",
            text: "Vou anotar na tabela.",
            calls: [{ id: "tabela-1", name: "table_insert", arguments: { table: (note[1] ?? "").trim(), values } }],
          },
          usage,
        };
      }
      // "Registre no mapa: cliente Loja Azul: paga por boleto" ou "... contrato 123 -> é do -> cliente Loja Azul" (spec 100).
      const mapa = /registre\s+no\s+mapa:\s*(cliente|produto|contrato|processo|pessoa)\s+(.+)$/iu.exec(task);
      if (mapa !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        const rest = (mapa[2] ?? "").trim();
        const args: Record<string, unknown> = { kind: (mapa[1] ?? "").toLowerCase() };
        if (rest.includes("->")) {
          const [name, relation, target] = rest.split("->").map((p) => p.trim());
          const t = /^(cliente|produto|contrato|processo|pessoa)\s+(.+)$/iu.exec(target ?? "");
          Object.assign(args, { name, relation, targetKind: t?.[1]?.toLowerCase() ?? "", targetName: t?.[2] ?? "" });
        } else {
          const i = rest.indexOf(":");
          Object.assign(
            args,
            i < 0 ? { name: rest } : { name: rest.slice(0, i).trim(), fact: rest.slice(i + 1).trim() },
          );
        }
        return {
          turn: {
            type: "tools",
            text: "Vou propor no mapa.",
            calls: [{ id: "mapa-1", name: "map_propose", arguments: args }],
          },
          usage,
        };
      }
      // "Quais skills você tem?" (spec 148): responde pelas instruções, onde entram as skills ativas do agente.
      if (/quais\s+(skills|habilidades)\s+voc[eê]\s+tem/iu.test(task)) {
        const system = messages.find((m) => m.role === "system")?.content ?? "";
        const names = [...system.matchAll(/^## Skill: (.+)$/gm)].map((m) => (m[1] ?? "").trim());
        const text = names.length === 0 ? "Ainda não tenho skills." : `Tenho estas skills: ${names.join(", ")}.`;
        return { turn: { type: "final", text }, usage };
      }
      // "Salve o arquivo resumo.md com: texto" (spec 143).
      const file = /salve\s+o\s+arquivo\s+(\S+)\s+com:\s*([\s\S]+)$/iu.exec(task);
      if (file !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        return {
          turn: {
            type: "tools",
            text: "Vou salvar o arquivo.",
            calls: [
              {
                id: "arquivo-1",
                name: "save_file",
                arguments: { name: file[1] ?? "", content: (file[2] ?? "").trim() },
              },
            ],
          },
          usage,
        };
      }
      // "Lembre que o cliente X prefere boleto" (spec 147).
      const memo = /^\s*lembr[ea]\s+que\s+(.+)$/iu.exec(task);
      if (memo !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        return {
          turn: {
            type: "tools",
            text: "Vou guardar na memória.",
            calls: [{ id: "memoria-1", name: "remember", arguments: { content: (memo[1] ?? "").trim() } }],
          },
          usage,
        };
      }
      if (/liste\s+os\s+membros/i.test(task)) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        return {
          turn: {
            type: "tools",
            text: "Vou listar.",
            calls: [{ id: "membros-1", name: "list_members", arguments: {} }],
          },
          usage,
        };
      }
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
