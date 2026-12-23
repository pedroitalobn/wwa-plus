import { guessArea, plain } from "../builder/guide.ts";
import type { BuilderLocale } from "../builder/types.ts";
import type { RoutineSchedule } from "../insights/types.ts";
import {
  MAX_STEPS,
  type StepAgent,
  type WorkflowDefinition,
  type WorkflowDraft,
  type WorkflowStep,
  type WorkflowTrigger,
} from "./types.ts";

const TEXTS: Readonly<Record<BuilderLocale, { manual: string; data: string; name: string }>> = {
  "pt-BR": { manual: "Quando você começar", data: "dados", name: "Novo workflow" },
  en: { manual: "When you start it", data: "data", name: "New workflow" },
  es: { manual: "Cuando lo inicies", data: "datos", name: "Nuevo workflow" },
};

/** Passo como o modelo ou as regras escrevem: sem id e sem agente. */
export type LooseStep =
  | { readonly kind: "task"; readonly text: string; readonly agent?: string }
  | {
      readonly kind: "decision";
      readonly text: string;
      readonly agent?: string;
      readonly yes: readonly LooseStep[];
      readonly no: readonly LooseStep[];
    };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const tidy = (text: string) =>
  text
    .trim()
    .replace(/^[,;.\s]+|[,;.\s]+$/g, "")
    .replace(/\s+/g, " ");

/** Quem faz o passo: o agente citado pelo nome; senão, o da área do assunto; senão, o Chefe ou o único que existe. */
export function agentFor(text: string, agents: readonly StepAgent[], named?: string): string | null {
  const said = named === undefined ? undefined : agents.find((a) => plain(a.name) === plain(named.trim()));
  if (said !== undefined) return said.id;
  const words = ` ${plain(text).replace(/[^a-z0-9]+/g, " ")} `;
  const cited = agents.find((a) =>
    words.includes(
      ` ${plain(a.name)
        .replace(/[^a-z0-9]+/g, " ")
        .trim()} `,
    ),
  );
  if (cited !== undefined) return cited.id;
  const area = guessArea(text, "administrativo");
  return (
    (
      agents.find((a) => a.area === area) ??
      agents.find((a) => a.area === "chefe") ??
      (agents.length === 1 ? agents[0] : undefined)
    )?.id ?? null
  );
}

/** Dá id e agente a cada passo. Os ids são estáveis na ordem de leitura; a tela cria os dela ao acrescentar. */
export function settleSteps(steps: readonly LooseStep[], agents: readonly StepAgent[]): WorkflowStep[] {
  let n = 0;
  const settle = (list: readonly LooseStep[]): WorkflowStep[] =>
    list.flatMap((s): WorkflowStep[] => {
      const text = tidy(s.text).slice(0, 2000);
      if (text === "" || n >= MAX_STEPS) return [];
      n += 1;
      const base = { id: `s${n}`, text, agentId: agentFor(text, agents, s.agent) };
      return s.kind === "task"
        ? [{ ...base, kind: "task" }]
        : [{ ...base, kind: "decision", yes: settle(s.yes), no: settle(s.no) }];
    });
  return settle(steps);
}

const WEEKDAYS: readonly (readonly [RegExp, number])[] = [
  [/\b(?:domingos?|sundays?)\b/, 0],
  [/\b(?:segundas?(?:-feiras?)?|mondays?|lunes)\b/, 1],
  [/\b(?:tercas?(?:-feiras?)?|tuesdays?|martes)\b/, 2],
  [/\b(?:quartas?(?:-feiras?)?|wednesdays?|miercoles)\b/, 3],
  [/\b(?:quintas?(?:-feiras?)?|thursdays?|jueves)\b/, 4],
  [/\b(?:sextas?(?:-feiras?)?|fridays?|viernes)\b/, 5],
  [/\b(?:sabados?|saturdays?)\b/, 6],
];
const TIME = /\b(?:as|at|a las?)\s+(\d{1,2})(?::(\d{2})|h(\d{2})?)?\s*(am|pm)?/;

function scheduleOf(clause: string, timezone: string): RoutineSchedule | null {
  const text = plain(clause);
  const every = /\b(?:a cada|every|cada)\s+(\d{1,3})\s*(?:horas?|hours?)\b/.exec(text);
  if (every !== null)
    return {
      kind: "hourly",
      atTime: null,
      weekday: null,
      everyHours: Math.min(Math.max(Number(every[1]), 1), 168),
      timezone,
    };
  const weekday = WEEKDAYS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  const time = TIME.exec(text);
  let hour = Number(time?.[1] ?? 8);
  if (time?.[4] === "pm" && hour < 12) hour += 12;
  if (time?.[4] === "am" && hour === 12) hour = 0;
  const minute = time?.[2] ?? time?.[3] ?? "00";
  const atTime = hour < 24 && Number(minute) < 60 ? `${String(hour).padStart(2, "0")}:${minute}` : "08:00";
  return { kind: weekday === null ? "daily" : "weekly", atTime, weekday, everyHours: null, timezone };
}

const EVENT = /^(?:quando|sempre que|assim que|when|whenever|cuando|siempre que)\s+/i;
const SCHEDULE =
  /^(?:tod[oa]s?\s+(?:[oa]s\s+|los\s+|las\s+)?(?:dias?|días?|domingos?|segundas?|ter[cç]as?|quartas?|quintas?|sextas?|s[aá]bados?|lunes|martes|mi[eé]rcoles|jueves|viernes)|diariamente|every\s|daily|cada\s+(?:d[ií]a|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|\d)|a cada\s+\d)/i;
const SUBJECT =
  /(?:^|\s)(?:um|uma|un|una|a|an|novo|nova|new|nuevo|nueva)\s+(?:novo\s+|nova\s+|new\s+|nuevo\s+|nueva\s+)?(\p{L}+)/iu;

export function triggerOf(clause: string | null, locale: BuilderLocale, timezone: string): WorkflowTrigger {
  const texts = TEXTS[locale];
  if (clause === null) return { kind: "manual", text: texts.manual, subject: texts.data };
  const text = capital(tidy(clause));
  if (EVENT.test(clause)) {
    const noun = SUBJECT.exec(clause.replace(EVENT, " "))?.[1]?.toLowerCase();
    return { kind: "event", text, subject: noun ?? texts.data };
  }
  const schedule = scheduleOf(clause, timezone);
  return schedule === null
    ? { kind: "manual", text, subject: texts.data }
    : { kind: "schedule", text, subject: texts.data, schedule };
}

// Depois de "e", só começa um passo novo se vem um verbo: "nome e telefone" fica junto.
const VERB =
  /^(?:\p{L}+(?:ar|er|ir|or)|avise|envie|mande|emita|registre|confira|crie|gere|responda|cobre|anote|salve|avisa|envía|envia|emite|registra|revisa|crea|genera|responde|guarda|check|send|notify|tell|issue|create|write|update|email|call|record|save|draft|reply|post|ask|schedule|generate|review|charge)(?![\p{L}])/iu;
const splitActions = (text: string): string[] => {
  const out: string[] = [];
  for (const piece of text.split(/\s*[,;]\s*|\s+(?:depois|e depois|then|and then|luego|y luego)\s+/iu)) {
    let rest = piece;
    let from = 0;
    for (const m of piece.matchAll(/\s+(?:e|and|y)\s+/giu)) {
      const after = piece.slice(m.index + m[0].length);
      if (!VERB.test(after)) continue;
      out.push(piece.slice(from, m.index));
      from = m.index + m[0].length;
      rest = after;
    }
    out.push(from === 0 ? piece : rest);
  }
  return out
    .map((s) => tidy(s.replace(/^(?:e|and|y|depois|then|luego|por fim|finally)\s+/iu, "")))
    .filter((s) => s !== "");
};

const IF = /^(?:e\s+|and\s+|y\s+)?(?:se|if|si)\s+/iu;
const ELSE = /\s*[,;.]?\s*(?:sen[aã]o|caso contr[aá]rio|otherwise|else|if not|si no|de lo contrario)\s*[,:]?\s+/iu;
const tasks = (text: string): LooseStep[] =>
  splitActions(text).map((s) => ({ kind: "task" as const, text: capital(s) }));

function sentence(text: string): LooseStep[] {
  // "conferir o estoque; se faltar, avisar": o "se" pode começar no meio da frase.
  const at = IF.test(text) ? 0 : (/[,;]\s*(?=(?:e\s+|and\s+|y\s+)?(?:se|if|si)\s)/iu.exec(text)?.index ?? -1);
  if (at < 0) return tasks(text);
  const before = tasks(text.slice(0, at));
  const rest = tidy(text.slice(at)).replace(IF, "");
  const comma = rest.search(/\s*(?:,|:|\s(?:ent[aã]o|then|entonces)\s)\s*/iu);
  if (comma < 0) return [...before, ...tasks(rest)];
  const question = `${capital(tidy(rest.slice(0, comma)))}?`;
  const [yes = "", ...no] = rest.slice(comma).split(ELSE);
  return [...before, { kind: "decision", text: question, yes: tasks(yes), no: no.flatMap(tasks) }];
}

/** Rascunho pelas regras: determinístico, sem modelo e sem rede. A pessoa corrige o que sair errado no próprio cartão. */
export function guideWorkflow(input: {
  readonly objective: string;
  readonly locale: BuilderLocale;
  readonly timezone: string;
  readonly agents: readonly StepAgent[];
}): WorkflowDraft {
  const text = input.objective.trim().replace(/\s+/g, " ");
  const starts = EVENT.test(text) || SCHEDULE.test(text);
  // O começo vai até a primeira vírgula (ou dois-pontos que não seja de um horário).
  const end = starts ? text.search(/,|:(?!\d)/) : -1;
  const clause = end > 0 ? text.slice(0, end) : null;
  // "Se faltar, avisar. Senão, emitir": o ponto antes do "senão" não separa.
  const body = (end > 0 ? text.slice(end + 1) : text).replace(
    /\.\s+(?=(?:sen[aã]o|caso contr[aá]rio|otherwise|else|if not|si no|de lo contrario)(?![\p{L}]))/giu,
    "; ",
  );
  const loose = body
    .split(/\.(?:\s+|$)/)
    .filter((s) => tidy(s) !== "")
    .flatMap(sentence);
  const trigger = triggerOf(clause, input.locale, input.timezone);
  return {
    name: nameOf(trigger, loose, input.locale),
    definition: {
      trigger,
      steps: settleSteps(loose, input.agents),
    } satisfies WorkflowDefinition,
    by: "guide",
  };
}

/** "Pedido: conferir o estoque"; sem um assunto, o primeiro passo dá o nome. */
const nameOf = (trigger: WorkflowTrigger, steps: readonly LooseStep[], locale: BuilderLocale) => {
  const first = tidy(steps[0]?.text ?? "").replace(/\?$/, "");
  const about = trigger.kind === "event" && trigger.subject !== TEXTS[locale].data ? capital(trigger.subject) : null;
  if (first === "") return about ?? TEXTS[locale].name;
  const text = about === null ? capital(first) : `${about}: ${first.charAt(0).toLowerCase()}${first.slice(1)}`;
  return text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text;
};
