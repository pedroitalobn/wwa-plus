import type { AgentArea } from "../harness/types.ts";
import type { CompanyProfile, Reason, Suggestions } from "./types.ts";

/** Só os dígitos; CNPJ válido pelos dois dígitos verificadores. */
export const cnpjDigits = (value: string) => value.replace(/\D/g, "");
export function validCnpj(value: string): boolean {
  const d = cnpjDigits(value);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const check = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((n, w, i) => n + w * Number(d[i]), 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return check(12) === Number(d[12]) && check(13) === Number(d[13]);
}

/** Setores pelo começo do código CNAE (divisão) e as áreas que eles costumam precisar (doc 26). */
const SECTORS: readonly { prefixes: readonly string[]; sector: string; areas: readonly AgentArea[] }[] = [
  { prefixes: ["4791"], sector: "ecommerce", areas: ["atendimento", "vendas", "marketing", "financas", "logistica"] },
  { prefixes: ["45", "46", "47"], sector: "comercio", areas: ["atendimento", "vendas", "financas", "compras"] },
  { prefixes: ["62", "63"], sector: "tecnologia", areas: ["comercial", "sucesso", "projetos", "financas"] },
  { prefixes: ["86", "87", "88"], sector: "saude", areas: ["atendimento", "administrativo", "financas"] },
  { prefixes: ["85"], sector: "educacao", areas: ["atendimento", "marketing", "financas"] },
  { prefixes: ["69"], sector: "contabilidade", areas: ["contabil", "atendimento", "administrativo"] },
  { prefixes: ["56"], sector: "alimentacao", areas: ["atendimento", "compras", "marketing"] },
  {
    prefixes: ["10", "11", "13", "14", "15", "16", "17", "18", "19", "2", "30", "31", "32", "33"],
    sector: "industria",
    areas: ["producao", "compras", "qualidade", "logistica", "comercial"],
  },
  { prefixes: ["49", "50", "51", "52", "53"], sector: "logistica", areas: ["logistica", "atendimento", "financas"] },
  { prefixes: ["41", "42", "43"], sector: "construcao", areas: ["projetos", "compras", "financas"] },
  {
    prefixes: ["70", "71", "72", "73", "74", "78", "82"],
    sector: "servicos",
    areas: ["comercial", "atendimento", "financas"],
  },
];

/** Sinais do site → áreas e conexões. */
const SIGNALS: Readonly<Record<string, { areas: readonly AgentArea[]; connection: string | null }>> = {
  shopify: { areas: ["vendas", "logistica", "atendimento"], connection: "shopify" },
  nuvemshop: { areas: ["vendas", "logistica", "atendimento"], connection: "nuvemshop" },
  vtex: { areas: ["vendas", "logistica", "atendimento"], connection: "vtex" },
  woocommerce: { areas: ["vendas", "logistica", "atendimento"], connection: "woocommerce" },
  mercadolivre: { areas: ["vendas", "logistica"], connection: "mercadolivre" },
  whatsapp: { areas: ["atendimento"], connection: "whatsapp" },
  instagram: { areas: ["marketing"], connection: "instagram" },
  hubspot: { areas: ["comercial", "marketing"], connection: "hubspot" },
  rdstation: { areas: ["marketing", "comercial"], connection: "rdstation" },
  googleanalytics: { areas: ["marketing"], connection: "googleanalytics" },
  vagas: { areas: ["rh"], connection: null },
  agendamento: { areas: ["atendimento"], connection: "agenda" },
};

/** Ordem do time base (doc 26): o Chefe primeiro, depois as áreas do MVP. */
const ORDER: readonly AgentArea[] = [
  "chefe",
  "atendimento",
  "comercial",
  "vendas",
  "marketing",
  "financas",
  "administrativo",
  "rh",
  "logistica",
  "compras",
  "sucesso",
  "projetos",
  "contabil",
  "producao",
  "qualidade",
  "inteligencia",
  "juridico",
  "ti",
  "assistente",
  "tarefas",
  "comunicacoes",
];

/**
 * Sugere as áreas a ativar e as conexões a fazer (doc 26, "Como o time nasce no onboarding"), sempre com o motivo: o setor pelo CNAE, o
 * porte e o que o site mostra. Regra determinística, sem modelo: a pessoa revisa e escolhe.
 */
export function suggest(profile: CompanyProfile): Suggestions {
  const areas = new Map<AgentArea, Reason[]>();
  const connections = new Map<string, Reason[]>();
  const addArea = (area: AgentArea, reason: Reason) => {
    const list = areas.get(area) ?? [];
    if (!list.some((r) => r.code === reason.code && r.detail === reason.detail)) list.push(reason);
    areas.set(area, list);
  };
  const addConnection = (key: string, reason: Reason) => {
    const list = connections.get(key) ?? [];
    if (!list.some((r) => r.code === reason.code && r.detail === reason.detail)) list.push(reason);
    connections.set(key, list);
  };
  addArea("chefe", { code: "sempre", detail: "" });
  const company = profile.company;
  for (const cnae of [company?.cnae, ...(company?.secondaryCnaes ?? [])]) {
    if (cnae == null) continue;
    const code = cnae.code.replace(/\D/g, "");
    const sector = SECTORS.find((s) => s.prefixes.some((p) => code.startsWith(p)));
    if (sector === undefined) continue;
    for (const area of sector.areas) addArea(area, { code: "cnae", detail: `${cnae.code} · ${cnae.description}` });
  }
  // Porte da Receita: a pequena empresa já pede o administrativo; a maior, também pessoas.
  if (company?.size === "EPP" || company?.size === "DEMAIS")
    addArea("administrativo", { code: "porte", detail: company.size });
  if (company?.size === "DEMAIS") addArea("rh", { code: "porte", detail: company.size });
  for (const signal of profile.site?.signals ?? []) {
    const rule = SIGNALS[signal];
    if (rule === undefined) continue;
    for (const area of rule.areas) addArea(area, { code: "site", detail: signal });
    if (rule.connection !== null) addConnection(rule.connection, { code: "site", detail: signal });
  }
  // Toda empresa usa e-mail e agenda; o banco entra quando há Finanças.
  addConnection("email", { code: "sempre", detail: "" });
  addConnection("agenda", { code: "sempre", detail: "" });
  if (areas.has("financas")) addConnection("banco", { code: "area", detail: "financas" });
  if (areas.has("comercial") || areas.has("vendas"))
    addConnection("crm", { code: "area", detail: areas.has("vendas") ? "vendas" : "comercial" });
  if (areas.size === 1) {
    // Sem CNAE nem sinais: o começo comum a qualquer empresa.
    for (const area of ["atendimento", "comercial", "financas"] as const) addArea(area, { code: "padrao", detail: "" });
  }
  return {
    areas: [...areas.entries()]
      .sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b))
      .map(([area, reasons]) => ({ area, reasons })),
    connections: [...connections.entries()].map(([key, reasons]) => ({ key, reasons })),
  };
}
