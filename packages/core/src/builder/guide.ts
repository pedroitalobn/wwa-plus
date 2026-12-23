import { AGENT_AREAS, type AgentArea, AUTONOMIES } from "../harness/types.ts";
import { workOf } from "../models/curation.ts";
import { MODEL_TEAMS, type WorkKind } from "../models/types.ts";
import { TEXTS } from "./texts.ts";
import {
  type AgentDraft,
  type AppEntry,
  AUDIENCES,
  type BuilderAnswers,
  type BuilderLocale,
  type BuilderQuestion,
} from "./types.ts";

export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Começos de palavra que apontam a área, nos três idiomas. Conta quantos aparecem; empate fica com a primeira da lista. */
const AREA_HINTS: readonly (readonly [AgentArea, readonly string[]])[] = [
  ["contabil", ["contab", "imposto", "fiscal", "tribut", "nota fisc", "account", "tax", "impuest"]],
  ["juridico", ["jurid", "contrat", "advog", "clausul", "lgpd", "legal", "lawyer", "contract", "abogad"]],
  [
    "financas",
    [
      "financ",
      "boleto",
      "cobran",
      "fatura",
      "factur",
      "conciliac",
      "caixa",
      "pagament",
      "inadimpl",
      "invoice",
      "payment",
      "billing",
      "cash",
      "pago",
      "finanz",
    ],
  ],
  [
    "rh",
    [
      "rh",
      "recrut",
      "curricul",
      "candidat",
      "ferias",
      "folha",
      "vaga",
      "hiring",
      "recruit",
      "payroll",
      "resume",
      "empleo",
      "vacacion",
    ],
  ],
  [
    "ti",
    [
      "codigo",
      "bug",
      "deploy",
      "servidor",
      "sistema fora",
      "suporte tecnico",
      "code",
      "server",
      "incident",
      "software",
      "repositori",
    ],
  ],
  [
    "marketing",
    [
      "marketing",
      "conteudo",
      "post",
      "anuncio",
      "campanha",
      "rede social",
      "redes sociais",
      "instagram",
      "blog",
      "newsletter",
      "content",
      "campaign",
      "ads",
      "social media",
      "contenido",
      "campan",
    ],
  ],
  [
    "logistica",
    [
      "logist",
      "entrega",
      "frete",
      "rastre",
      "estoque",
      "transport",
      "shipping",
      "delivery",
      "stock",
      "inventory",
      "envio",
      "almacen",
    ],
  ],
  [
    "compras",
    ["compra", "fornecedor", "cotac", "supplier", "purchas", "procurement", "quote from", "proveedor", "cotizac"],
  ],
  [
    "sucesso",
    [
      "sucesso do cliente",
      "retenc",
      "churn",
      "renovac",
      "onboarding",
      "customer success",
      "retention",
      "renewal",
      "exito del cliente",
    ],
  ],
  [
    "vendas",
    [
      "vend",
      "lead",
      "proposta",
      "orcament",
      "prospec",
      "qualific",
      "sales",
      "sell",
      "proposal",
      "ventas",
      "propuesta",
      "presupuest",
    ],
  ],
  ["comercial", ["comercial", "parceri", "partnership", "alianza"]],
  [
    "inteligencia",
    [
      "relatorio",
      "indicador",
      "analis",
      "dashboard",
      "pesquisa de mercado",
      "concorren",
      "report",
      "metric",
      "insight",
      "analy",
      "competitor",
      "informe",
      "competidor",
    ],
  ],
  [
    "projetos",
    ["projeto", "cronograma", "reuniao", "tarefas do time", "project", "roadmap", "meeting", "proyecto", "reunion"],
  ],
  ["producao", ["producao", "fabrica", "chao de fabrica", "manufactur", "factory", "produccion"]],
  ["qualidade", ["qualidade", "auditor", "inspec", "quality", "audit", "calidad"]],
  [
    "administrativo",
    [
      "administrativ",
      "documentos da empresa",
      "agenda",
      "e-mail",
      "email",
      "planilha",
      "office",
      "calendar",
      "spreadsheet",
      "correo",
    ],
  ],
  [
    "atendimento",
    [
      "atend",
      "cliente",
      "duvida",
      "suporte",
      "reclam",
      "whatsapp",
      "sac",
      "chat",
      "support",
      "customer",
      "question",
      "complain",
      "atencion",
      "duda",
    ],
  ],
  ["chefe", ["coorden", "time inteiro", "delegar", "coordinat", "orchestrat", "equipo entero"]],
];

const starts = (text: string, hint: string) => new RegExp(`(^|[^a-z0-9])${hint}`).test(text);

export function guessArea(objective: string, fallback: AgentArea): AgentArea {
  const text = plain(objective);
  let best: { area: AgentArea; score: number } = { area: fallback, score: 0 };
  for (const [area, hints] of AREA_HINTS) {
    const score = hints.filter((h) => starts(text, h)).length;
    if (score > best.score) best = { area, score };
  }
  return best.area;
}

/** Documento e código pedem outro tipo de trabalho mesmo numa área que normalmente não os tem. */
function guessWork(objective: string, area: AgentArea): WorkKind {
  const text = plain(objective);
  if (["contrat", "contract", "document", "pdf", "clausul"].some((h) => starts(text, h))) return "documents";
  if (["codigo", "code ", "bug", "repositor"].some((h) => starts(text, h))) return "code";
  if (["relatorio", "report", "informe", "concilia", "reconcil", "analis", "analy"].some((h) => starts(text, h)))
    return "analysis";
  return workOf(area);
}

const CUSTOMER_FACING: readonly WorkKind[] = ["service", "sales"];

/** Apps que o objetivo cita vêm primeiro; depois, os úteis para o trabalho. No máximo quatro. */
export function suggestApps(objective: string, work: WorkKind, apps: readonly AppEntry[]): string[] {
  const text = plain(objective);
  const named = apps.filter((a) => a.hints.some((h) => starts(text, h)));
  const useful = apps.filter((a) => a.url !== null && a.works.includes(work) && !named.includes(a));
  return [...named, ...useful].slice(0, 4).map((a) => a.id);
}

/** Quem pede para ver antes já respondeu quanto o agente faz sozinho. */
const ASKS_FIRST = [
  "antes de envi",
  "antes de public",
  "antes de mand",
  "me mostr",
  "aprov",
  "before send",
  "before publish",
  "show me",
  "approv",
  "mostrarme",
  "mostrarmelo",
];

export function questionsFor(work: WorkKind, objective = ""): BuilderQuestion[] {
  const facing = CUSTOMER_FACING.includes(work);
  const asked = ASKS_FIRST.some((h) => starts(plain(objective), h));
  return [
    { id: "audience", options: [...AUDIENCES], suggested: facing ? "customers" : "team" },
    { id: "autonomy", options: [...AUTONOMIES], suggested: facing || asked ? "ask" : "undoable" },
    { id: "style", options: [...MODEL_TEAMS], suggested: "balanced" },
  ];
}

export interface GuideInput {
  readonly objective: string;
  readonly answers: BuilderAnswers;
  readonly locale: BuilderLocale;
  readonly apps: readonly AppEntry[];
  readonly fallbackArea: AgentArea;
  /** O que a pessoa mudou no cartão ou o que o modelo escreveu; vale sobre as regras. */
  readonly fixed?: {
    readonly name?: string | undefined;
    readonly area?: AgentArea | undefined;
    readonly work?: WorkKind | undefined;
    readonly does?: readonly string[] | undefined;
    readonly firstTasks?: readonly string[] | undefined;
    readonly rules?: readonly string[] | undefined;
  };
}

/** Rascunho pelas regras: determinístico, sem modelo e sem rede. */
export function guideDraft(input: GuideInput): AgentDraft {
  const texts = TEXTS[input.locale];
  const objective = input.objective.trim().replace(/\s+/g, " ");
  const area = input.fixed?.area ?? guessArea(objective, input.fallbackArea);
  const work = input.fixed?.work ?? guessWork(objective, area);
  const name = input.fixed?.name ?? texts.names[area];
  const questions = questionsFor(work, objective);
  const suggested = (id: BuilderQuestion["id"]) => questions.find((q) => q.id === id)?.suggested;
  const answers = {
    audience: input.answers.audience ?? (suggested("audience") as (typeof AUDIENCES)[number]),
    autonomy: input.answers.autonomy ?? (suggested("autonomy") as (typeof AUTONOMIES)[number]),
    style: input.answers.style ?? (suggested("style") as (typeof MODEL_TEAMS)[number]),
  };
  const first = objective.charAt(0).toUpperCase() + objective.slice(1).replace(/[.!]+$/, "");
  const does = input.fixed?.does ?? [first.length > 140 ? `${first.slice(0, 137)}…` : first, ...texts.does[work]];
  const bullet = (items: readonly string[]) => items.map((i) => `- ${i}`).join("\n");
  return {
    name,
    area,
    work,
    does,
    instructions: [
      texts.role(name),
      `## ${texts.objective}\n${objective}`,
      `## ${texts.how}\n${bullet([...does.slice(input.fixed?.does === undefined ? 1 : 0), texts.audience[answers.audience]])}`,
      `## ${texts.limits}\n${bullet([texts.autonomy[answers.autonomy], ...(input.fixed?.rules ?? []), ...texts.rules])}`,
    ].join("\n\n"),
    firstTasks: input.fixed?.firstTasks ?? [...texts.tasks[work]],
    answers,
    questions,
    appIds: suggestApps(objective, work, input.apps),
    by: "guide",
  };
}

export const isArea = (value: unknown): value is AgentArea =>
  typeof value === "string" && (AGENT_AREAS as readonly string[]).includes(value);
