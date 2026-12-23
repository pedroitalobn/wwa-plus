import { flagKnowledgeTool } from "../brain/curation.ts";
import { brainSearchTool } from "../brain/tools.ts";
import { checkMiniApp } from "../miniapps/checks.ts";
import { CAPABILITIES } from "../miniapps/types.ts";
import { splitWorkTool } from "./team.ts";
import type { HarnessTool } from "./types.ts";

/** Ferramenta de teste: espera alguns segundos (simula trabalho longo, como uma consulta lenta). */
export const waitTool: HarnessTool = {
  spec: {
    name: "wait",
    sample: true,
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
    sample: true,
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
    sample: true,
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

/** Delega uma tarefa a outro agente do workspace (spec 152). Cria uma tarefa que pode ser cancelada: um clique para desfazer. */
export const delegateTool: HarnessTool = {
  spec: {
    name: "delegate",
    description: "Delega uma tarefa a outro agente do workspace e segue sem esperar o resultado.",
    parameters: {
      type: "object",
      properties: { agent: { type: "string" }, task: { type: "string" } },
      required: ["agent", "task"],
    },
    undo: "one_click",
  },
  async run(args, _signal, context) {
    const agent = String(args.agent ?? "").trim();
    const child = await context.delegate(agent, String(args.task ?? ""));
    return child === null ? `agente não encontrado: ${agent}` : `delegado para ${agent} (execução ${child})`;
  },
};

/** Ferramenta de teste que exige ver o diretório (spec 152): a cadeia de quem pediu decide se roda. */
export const listMembersTool: HarnessTool = {
  spec: {
    name: "list_members",
    description: "Lista as pessoas da organização (simulada).",
    parameters: { type: "object", properties: {} },
    undo: "one_click",
    requires: "members.read",
  },
  async run() {
    return "Membros da organização (simulado): Ana Alfa, Caio Colaborador, Duda Atendente";
  },
};

/** Insere uma linha numa tabela da organização (spec 151). Desfazer custa limpeza: a linha fica com versão e pode ser apagada. */
export const tableInsertTool: HarnessTool = {
  spec: {
    name: "table_insert",
    description: "Insere uma linha numa tabela da organização. Informe o nome da tabela e os valores por coluna.",
    parameters: {
      type: "object",
      properties: { table: { type: "string" }, values: { type: "object" } },
      required: ["table", "values"],
    },
    undo: "cleanup",
  },
  async run(args, _signal, context) {
    const table = typeof args.table === "string" ? args.table : "";
    const values =
      typeof args.values === "object" && args.values !== null ? (args.values as Record<string, unknown>) : {};
    const r = await context.tableInsert(table, values);
    if (r.status === "ok") return `Linha inserida na tabela ${table}.`;
    if (r.status === "invalid") return `Valor inválido na coluna ${r.field}.`;
    if (r.status === "not_found") return `Não achei a tabela ${table}.`;
    return `Sem acesso de escrita à tabela ${table}: o agente precisa estar num time com acesso.`;
  },
};

/** Guarda algo na memória do agente (spec 147). Desfazer em um clique: a pessoa apaga na tela de memória. */
export const rememberTool: HarnessTool = {
  spec: {
    name: "remember",
    description: "Guarda um fato na memória do agente para as próximas tarefas.",
    parameters: { type: "object", properties: { content: { type: "string" } }, required: ["content"] },
    undo: "one_click",
  },
  async run(args, _signal, context) {
    const content = typeof args.content === "string" ? args.content.trim() : "";
    if (content === "") return "Nada para guardar.";
    await context.remember(content.slice(0, 2000));
    return `Guardei na memória: ${content.slice(0, 200)}`;
  },
};

/** Propõe no Mapa Vivo (spec 100): a entidade, um fato sobre ela ou uma ligação; vira proposta com a execução como recibo. */
export const mapProposeTool: HarnessTool = {
  spec: {
    name: "map_propose",
    description:
      "Propõe no mapa da empresa uma entidade (cliente, produto, contrato, processo, pessoa, fornecedor ou politica), um fato sobre ela ou uma ligação com outra.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string" },
        name: { type: "string" },
        fact: { type: "string" },
        relation: { type: "string" },
        targetKind: { type: "string" },
        targetName: { type: "string" },
      },
      required: ["kind", "name"],
    },
    undo: "one_click",
  },
  async run(args, _signal, context) {
    const text = (key: string) =>
      typeof args[key] === "string" && (args[key] as string).trim() !== "" ? (args[key] as string) : null;
    const name = text("name") ?? "";
    const r = await context.mapPropose({
      kind: text("kind") ?? "",
      name,
      fact: text("fact"),
      relation: text("relation"),
      targetKind: text("targetKind"),
      targetName: text("targetName"),
    });
    return r.status === "ok"
      ? `Proposta registrada no mapa sobre ${name}, aguardando revisão.`
      : "Proposta inválida para o mapa.";
  },
};

/** Salva um arquivo de texto do agente na biblioteca (spec 143). Desfazer em um clique: apagar na biblioteca. */
export const saveFileTool: HarnessTool = {
  spec: {
    name: "save_file",
    description: "Salva um arquivo de texto (relatório, planilha CSV, nota) na biblioteca de arquivos da empresa.",
    parameters: {
      type: "object",
      properties: { name: { type: "string" }, content: { type: "string" } },
      required: ["name", "content"],
    },
    undo: "one_click",
  },
  async run(args, _signal, context) {
    const name = typeof args.name === "string" ? args.name.trim().slice(0, 200) : "";
    const content = typeof args.content === "string" ? args.content.slice(0, 200_000) : "";
    if (name === "") return "Arquivo sem nome.";
    const lower = name.toLowerCase();
    const mime = lower.endsWith(".csv") ? "text/csv" : lower.endsWith(".md") ? "text/markdown" : "text/plain";
    await context.saveFile(name, mime, content);
    return `Arquivo ${name} salvo na biblioteca.`;
  },
};

/**
 * Escreve um artefato de tipo (spec 121): sem `artifactId` cria (documento, relatório ou apresentação); com ele, grava a próxima versão.
 * O conteúdo é markdown simples que o tipo valida e desenha. Desfazer em um clique: a versão anterior continua lá.
 */
export const artifactWriteTool: HarnessTool = {
  spec: {
    name: "artifact_write",
    description:
      "Cria um artefato (documento, relatório ou apresentação) em markdown ou grava a próxima versão de um artefato existente.",
    parameters: {
      type: "object",
      properties: {
        artifactId: { type: "string" },
        kind: { type: "string", enum: ["documento", "relatorio", "apresentacao"] },
        title: { type: "string" },
        content: { type: "string" },
        note: { type: "string" },
      },
      required: ["content"],
    },
    undo: "one_click",
  },
  async run(args, _signal, context) {
    const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
    const r = await context.artifactWrite({
      artifactId: text("artifactId") || null,
      kind: text("kind"),
      title: text("title"),
      content: text("content"),
      note: text("note") || null,
    });
    if (r.status === "ok")
      return r.version === 1 ? `Artefato criado: ${text("title")}.` : `Versão ${r.version} gravada.`;
    return r.status === "not_found" ? "Artefato não encontrado." : "Artefato inválido.";
  },
};

/**
 * Escreve um mini app (spec 122): HTML com o script do app, que fala com a plataforma só pela ponte (`wwa.call(capacidade, método, dados)`),
 * e o manifesto com as capacidades. As verificações rodam antes de gravar e voltam ao agente como ESPERADO × VISTO. Desfazer em um clique:
 * a versão anterior continua lá, e nada roda antes de uma pessoa aprovar as capacidades.
 */
export const appWriteTool: HarnessTool = {
  spec: {
    name: "app_write",
    description:
      "Cria um mini app (HTML e script que usa só wwa.call(capacidade, método, dados)) com o manifesto de capacidades, ou grava a próxima versão.",
    parameters: {
      type: "object",
      properties: {
        appId: { type: "string" },
        title: { type: "string" },
        source: { type: "string" },
        capabilities: { type: "array", items: { type: "string", enum: [...CAPABILITIES] } },
        note: { type: "string" },
      },
      required: ["source", "capabilities"],
    },
    undo: "one_click",
  },
  async run(args, _signal, context) {
    const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
    const capabilities = Array.isArray(args.capabilities) ? args.capabilities.filter((c) => typeof c === "string") : [];
    const failures = checkMiniApp(text("source"), capabilities);
    if (failures.length > 0)
      return `Verificações falharam: ${failures.map((f) => `ESPERADO ${f.expected} × VISTO ${f.seen}`).join("; ")}.`;
    const r = await context.appWrite({
      appId: text("appId") || null,
      title: text("title"),
      source: text("source"),
      capabilities,
      note: text("note") || null,
    });
    if (r.status === "ok")
      return r.version === 1
        ? `Mini app criado: ${text("title")}. Aguarda a aprovação das capacidades (${capabilities.join(", ")}).`
        : `Versão ${r.version} gravada.`;
    return r.status === "not_found" ? "Mini app não encontrado." : "Mini app inválido.";
  },
};

export const DEFAULT_TOOLS: readonly HarnessTool[] = [
  waitTool,
  checkTool,
  sendEmailTool,
  delegateTool,
  splitWorkTool,
  listMembersTool,
  tableInsertTool,
  rememberTool,
  mapProposeTool,
  saveFileTool,
  artifactWriteTool,
  appWriteTool,
  brainSearchTool,
  flagKnowledgeTool,
];
