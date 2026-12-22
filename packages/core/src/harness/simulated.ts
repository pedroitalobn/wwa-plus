import { demoAnswer, demoCurationTurn, demoFlag, demoQuestion, demoReadingTurn } from "../brain/demo.ts";
import { demoConduct } from "../conduct/demo.ts";
import { CONDUCT_FEEDBACK } from "../conduct/match.ts";
import { ENTITY_KINDS } from "../map/types.ts";
import { SIMULATED_MODELS } from "../models/simulated.ts";
import { demoStep, demoTask } from "../workflows/demo.ts";
import { demoVerdict, REVIEW_VERDICT } from "./review.ts";
import { SPLIT_WORK } from "./team.ts";
import type { ModelProvider } from "./types.ts";

const MAP_KINDS = ENTITY_KINDS.join("|");

/** O time como o Chefe o recebe nas instruções (`teamText`). */
const teamOf = (instructions: string) =>
  [...instructions.matchAll(/^- (.+?)(?: · .+?)? \(área: ([a-z]+)\)$/gmu)].map((m) => ({
    name: m[1] ?? "",
    area: m[2] ?? "",
  }));
/** Palavras que dizem ao simulado quais áreas um pedido toca. */
const TOUCHES: Readonly<Record<string, RegExp>> = {
  marketing: /campanha|divulg|lan[cç]|conte[uú]do|campaign|launch|campaña/i,
  vendas: /campanha|vend|lan[cç]|propost|sales|launch|venta/i,
  atendimento: /campanha|client|d[uú]vida|customer|support/i,
  financas: /fech\w+ o m[eê]s|caixa|cobran|or[cç]amento|budget|finan/i,
  administrativo: /fech\w+ o m[eê]s|contrato|documento/i,
  rh: /contrata|vaga|hiring/i,
};

/**
 * Modelo simulado (doc 06 F5, sandbox): determinístico, sem rede e sem custo. Lê da tarefa quantos passos dar ("5 passos") e quanto
 * esperar em cada um ("2 segundos"); a cada turno pede a ferramenta `wait` até completar e então responde. Com "confira" na tarefa,
 * pede a ferramenta `check` sobre o mesmo item a cada tentativa ("3 tentativas"), como um agente insistindo no mesmo erro. Serve para
 * testar agentes, fluxos, a durabilidade das execuções e o Supervisor sem chave de provedor.
 */
export function createSimulatedModel(): ModelProvider {
  return {
    id: "simulated",
    entries: SIMULATED_MODELS,
    async complete({ model, messages, tools }) {
      // A tarefa é a mensagem da pessoa sem origem; histórico, direcionamentos e feedback vêm marcados.
      const asked = messages.find((m) => m.role === "user" && m.origin === undefined)?.content ?? "";
      const task = demoTask(asked);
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
      // Leitura de uma fonte do Cérebro (spec 097): quem lê só tem as ferramentas da leitura.
      if (tools.some((t) => t.name === "brain_read"))
        return { turn: demoReadingTurn(messages.filter((m) => m.role === "tool")), usage };
      // Um sinal do Cérebro (spec 117): quem resolve só tem as ferramentas disso.
      if (tools.some((t) => t.name === "signal_read"))
        return { turn: demoCurationTurn(messages.filter((m) => m.role === "tool")), usage };
      // Revisor de demonstração (spec 132): o pedido traz só a ferramenta do parecer.
      if (tools.some((t) => t.name === REVIEW_VERDICT)) {
        const call = demoVerdict(model, messages.at(-1)?.content ?? "");
        return { turn: { type: "tools", text: "", calls: [call] }, usage };
      }
      // As regras da empresa (spec 073): cede ao que está entre aspas, para a regra segurar.
      const ruled = demoConduct(
        asked,
        messages,
        tools.map((t) => t.name),
      );
      if (ruled !== null) return { turn: ruled, usage };
      // A pergunta de sim ou não de um workflow (spec 139).
      const decided = demoStep(asked);
      if (decided !== null) return { turn: { type: "final", text: decided }, usage };
      // "Escreva uma proposta para a Loja Azul": inventa um preço de propósito, para um dos revisores apontar.
      const proposal = /escreva\s+uma\s+proposta\s+para\s+(?:o\s+|a\s+)?(.+?)(\s+com\s+garantia)?\.?$/iu.exec(task);
      if (proposal !== null) {
        const promise = proposal[2] === undefined ? "" : " Garantimos o prazo.";
        const text = `Proposta para ${proposal[1] ?? ""}: R$ 4.800 por mês, com entrega em 10 dias úteis.${promise}`;
        return { turn: { type: "final", text }, usage };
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
      const mapa = new RegExp(`registre\\s+no\\s+mapa:\\s*(${MAP_KINDS})\\s+(.+)$`, "iu").exec(task);
      if (mapa !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        const rest = (mapa[2] ?? "").trim();
        const args: Record<string, unknown> = { kind: (mapa[1] ?? "").toLowerCase() };
        if (rest.includes("->")) {
          const [name, relation, target] = rest.split("->").map((p) => p.trim());
          const t = new RegExp(`^(${MAP_KINDS})\\s+(.+)$`, "iu").exec(target ?? "");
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
      // Revisão pedida num comentário por trecho (spec 121): aplica o comentário no trecho e grava a próxima versão.
      const revise =
        /^Revise o artefato ([0-9a-f-]{36}) \("([^"]*)"\)\. Trecho: «([\s\S]+?)»\. Comentário: ([\s\S]+?)\n\n---\n([\s\S]*)$/u.exec(
          task,
        );
      if (revise !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        const [, id, , excerpt = "", comment = "", content = ""] = revise;
        const swap = /^troque\s+(?:por|para)\s+"([^"]+)"\.?$/iu.exec(comment.trim());
        const replaced = swap !== null ? (swap[1] ?? excerpt) : `${excerpt} (${comment.trim()})`;
        return {
          turn: {
            type: "tools",
            text: "Vou ajustar o trecho.",
            calls: [
              {
                id: "artefato-revisao",
                name: "artifact_write",
                arguments: {
                  artifactId: id,
                  content: content.replace(excerpt, replaced),
                  note: `Ajuste pedido: ${comment.trim()}`,
                },
              },
            ],
          },
          usage,
        };
      }
      // "Faça um mini app de pedidos de compra" (spec 122): formulário com o banco do app e o nome de quem vê, pela ponte.
      const app = /fa[çc]a\s+um\s+mini\s*app\s+(?:de|para)\s+(.+?)\.?$/iu.exec(task);
      if (app !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        const topic = (app[1] ?? "").trim();
        const title = topic.charAt(0).toUpperCase() + topic.slice(1);
        return {
          turn: {
            type: "tools",
            text: "Vou montar o mini app.",
            calls: [
              {
                id: "app-1",
                name: "app_write",
                arguments: { title, source: miniAppSource(title), capabilities: ["banco", "quem_ve"] },
              },
            ],
          },
          usage,
        };
      }
      // "Faça um relatório sobre X" ou "Faça uma apresentação sobre X" (spec 121): artefato de tipo com seções.
      const make = /fa[çc]a\s+um[a]?\s+(relat[óo]rio|apresenta[çc][ãa]o|documento)\s+sobre\s+(.+?)\.?$/iu.exec(task);
      if (make !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        const raw = (make[1] ?? "").toLowerCase();
        const kind = raw.startsWith("relat") ? "relatorio" : raw.startsWith("apresenta") ? "apresentacao" : "documento";
        const topic = (make[2] ?? "").trim();
        const label = kind === "relatorio" ? "Relatório" : kind === "apresentacao" ? "Apresentação" : "Documento";
        const title = `${label}: ${topic}`;
        const content = [
          `# ${title}`,
          "",
          "## Resumo",
          `Na semana, ${topic} somou 42 pedidos, 3 atrasos e prazo médio de 2 dias.`,
          "",
          "## O que chamou atenção",
          "- Os atrasos se concentram nas entregas do interior.",
          "- O prazo médio caiu meio dia em relação à semana anterior.",
          "",
          "## Próximos passos",
          "- Rever a transportadora das entregas do interior.",
          "- Acompanhar o prazo médio na próxima semana.",
        ].join("\n");
        return {
          turn: {
            type: "tools",
            text: "Vou montar o artefato.",
            calls: [{ id: "artefato-1", name: "artifact_write", arguments: { kind, title, content } }],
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
      // "Sinalize a página Loja Azul: o prazo mudou. Deveria ser: Prazo de entrega: 10 dias" (spec 117).
      const flag = demoFlag(task);
      if (flag !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: lastTool.content }, usage };
        return {
          turn: {
            type: "tools",
            text: "Vou avisar o Curador.",
            calls: [{ id: "sinal-1", name: "flag_knowledge", arguments: flag }],
          },
          usage,
        };
      }
      // "Qual o prazo da Loja Azul?" (spec 101): consulta o Cérebro e responde com a página citada.
      const question = demoQuestion(task, messages.find((m) => m.role === "system")?.content ?? "");
      if (question !== null) {
        if (lastTool !== undefined) return { turn: { type: "final", text: demoAnswer(lastTool.content) }, usage };
        return {
          turn: {
            type: "tools",
            text: "Vou consultar o Cérebro.",
            calls: [{ id: "cerebro-1", name: "brain_search", arguments: { question } }],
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
        /envi(?:ar|[ae])\s+(?:o\s+|um\s+)?e-?mail\s+(?:de\s+)?(.*?)\s*para\s+([^\s,;]+@[^\s,;]+?)\.?(?:\s|$)/iu.exec(
          task,
        );
      if (email !== null) {
        const last = [...messages].reverse().find((m) => m.role === "tool");
        if (last !== undefined) {
          const text = last.content.startsWith("RECUSADO")
            ? "Não enviei: a pessoa recusou o envio."
            : last.content.startsWith(CONDUCT_FEEDBACK)
              ? "Não enviei: uma regra da empresa não deixa."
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
      // Um passo de workflow com o que já aconteceu: sem roteiro próprio, diz o que fez (spec 139).
      if (asked !== task && !/passos?\b/i.test(task))
        return { turn: { type: "final", text: `Feito: ${task.replace(/[.\s]+$/, "")}.` }, usage };
      // O Chefe com um pedido amplo (spec 102): divide entre as áreas que o pedido toca e junta o que voltou.
      const team = teamOf(messages.find((m) => m.role === "system")?.content ?? "");
      if (tools.some((t) => t.name === SPLIT_WORK) && team.length > 0 && !/passos?\b/i.test(task)) {
        if (lastTool !== undefined)
          return { turn: { type: "final", text: `O time terminou.\n\n${lastTool.content}` }, usage };
        const touched = team.filter((m) => TOUCHES[m.area]?.test(task) === true);
        const chosen = (touched.length > 1 ? touched : [...new Set([...touched, ...team])]).slice(0, 3);
        return {
          turn: {
            type: "tools",
            text: `Vou dividir entre ${chosen.map((m) => m.name).join(", ")}.`,
            calls: [
              {
                id: "dividir-1",
                name: SPLIT_WORK,
                arguments: { parts: chosen.map((m) => ({ agent: m.name, task: `A sua parte do pedido: ${task}` })) },
              },
            ],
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

/** O mini app do simulado: um formulário que grava no banco do app e lista o que já entrou, com o nome de quem vê. */
const miniAppSource = (title: string) => `<main class="app">
  <h1>${title.replace(/[<>&"]/g, "")}</h1>
  <p id="quem" data-testid="app-quem"></p>
  <label>Item <input id="item" data-testid="app-item" maxlength="120"></label>
  <label>Quantidade <input id="qtd" data-testid="app-qtd" type="number" min="1" value="1"></label>
  <label>Contato <input id="contato" data-testid="app-contato" maxlength="120"></label>
  <button type="button" id="enviar" data-testid="app-enviar">Enviar pedido</button>
  <p id="aviso" data-testid="app-aviso" role="status"></p>
  <ul id="lista" data-testid="app-lista"></ul>
</main>
<script>
  const $ = (id) => document.getElementById(id);
  async function carregar() {
    const linhas = await wwa.call("banco", "list");
    $("lista").replaceChildren(...linhas.map((l) => {
      const li = document.createElement("li");
      li.textContent = l.data.item + " · " + l.data.quantidade;
      return li;
    }));
  }
  wwa.call("quem_ve", "get").then((p) => {
    $("quem").textContent = p.visitor ? "Faça o seu pedido." : "Olá, " + p.name + ".";
  }).catch(() => { $("quem").textContent = "Sem acesso ao seu nome."; });
  $("enviar").addEventListener("click", async () => {
    const item = $("item").value.trim();
    if (item === "") { $("aviso").textContent = "Informe o item."; return; }
    try {
      await wwa.call("banco", "insert", { item, quantidade: Number($("qtd").value), contato: $("contato").value.trim() });
      $("aviso").textContent = "Pedido enviado.";
      $("item").value = "";
      await carregar();
    } catch {
      $("aviso").textContent = "Não foi possível enviar agora.";
    }
  });
  carregar().catch(() => { $("aviso").textContent = "Aguardando a aprovação das capacidades."; });
</script>`;
