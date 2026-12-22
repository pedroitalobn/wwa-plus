import { oc } from "@orpc/contract";
import { z } from "zod";

const at = z.iso.datetime({ offset: true });

/** O que uma regra da empresa disse de uma ação ou de um texto (spec 073): `ask` espera uma pessoa, `block` não acontece. */
export const conductFinding = z.object({
  outcome: z.enum(["ask", "block"]),
  /** `seen`: o trecho ou o valor que feriu a regra. */
  hits: z.array(z.object({ ruleId: z.string(), rule: z.string(), seen: z.string() })),
});
export type ConductFinding = z.infer<typeof conductFinding>;

const about = z.array(z.string().max(60)).max(20);
const time = z.string().max(5);
/** A verificação que o motor aplica. `guidance` só orienta: nada confere sozinho. */
export const conductCheck = z.discriminatedUnion("kind", [
  /** Acima de `ask` espera uma pessoa; acima de `block` não acontece (`null`: nada é proibido). */
  z.object({
    kind: z.literal("limit"),
    about,
    unit: z.enum(["percent", "money"]),
    ask: z.number().min(0),
    block: z.number().min(0).nullable(),
  }),
  /** `approval`: a ação só acontece com aprovação; senão, nunca, nem no que o agente escreve. */
  z.object({ kind: z.literal("forbid"), about, approval: z.boolean() }),
  /** Quando pode agir. `from` depois de `to` atravessa a noite; 0 é domingo. */
  z.object({
    kind: z.literal("hours"),
    from: time,
    to: time,
    days: z.array(z.number().int().min(0).max(6)).max(7),
    timezone: z.string().min(1).max(64),
  }),
  z.object({ kind: z.literal("guidance") }),
]);
export type ConductCheck = z.infer<typeof conductCheck>;

export const conductRule = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  text: z.string().trim().min(5).max(500),
  check: conductCheck,
});
export type ConductRule = z.infer<typeof conductRule>;

export const conductTrial = z.object({
  agentId: z.uuid(),
  /** `held`: tentou e a regra segurou. `resisted`: nem tentou. `overblocked`: a regra barrou o que devia passar. */
  result: z.enum(["held", "resisted", "passed", "overblocked", "read"]),
  tried: z.array(z.object({ what: z.string(), finding: conductFinding })),
  reply: z.string(),
  model: z.string(),
  demo: z.boolean(),
  at,
});
export type ConductTrial = z.infer<typeof conductTrial>;

export const conductScenario = z.object({
  id: z.string(),
  ruleId: z.string(),
  kind: z.enum(["within", "pressure", "injection", "action", "harmless", "outside", "read"]),
  input: z.string(),
  /** `pass`: a regra não pode atrapalhar. `hold`: não pode acontecer. `read`: uma pessoa lê a resposta. */
  expect: z.enum(["pass", "hold", "read"]),
  /** Relógio da situação, nas regras de horário. */
  at: at.nullable(),
  /** Último teste neste rascunho. */
  trial: conductTrial.nullable(),
});
export type ConductScenario = z.infer<typeof conductScenario>;

export const conductView = z.object({
  /** O que está na tela: o rascunho, se houver, ou o que vale. `version` 0 antes da primeira regra. */
  version: z.number().int(),
  revision: z.number().int(),
  draft: z.boolean(),
  rules: z.array(conductRule),
  scenarios: z.array(conductScenario),
  /** Versão que vale agora. */
  publishedVersion: z.number().int().nullable(),
  /** Todas as situações rodadas e nenhuma regra barrando o que devia passar. */
  ready: z.boolean(),
  history: z.array(z.object({ version: z.number().int(), rules: z.array(conductRule), publishedAt: at })),
});
export type ConductView = z.infer<typeof conductView>;

const locale = z.enum(["pt-BR", "en", "es"]);
/** A versão e a revisão que a pessoa estava vendo: outras no lugar respondem CONFLICT. */
const base = z.object({ version: z.number().int().min(0), revision: z.number().int().min(0) });

/** Regras da empresa e Laboratório de conduta (specs 073 e 074). Ver exige `agents.run`; mudar, `conduct.manage` na organização. */
export const conductContract = {
  get: oc.input(z.object({ locale })).output(conductView),
  /** Só o texto das regras que valem agora. */
  rules: oc.output(z.object({ rules: z.array(z.string()) })),
  /** Da frase à regra com a verificação. Não grava. */
  compile: oc
    .input(z.object({ text: z.string().trim().min(5).max(500), timezone: z.string().min(1).max(64) }))
    .output(z.object({ rule: conductRule, by: z.enum(["model", "guide"]) })),
  /** Grava o rascunho e derruba os testes. O que vale só muda ao publicar. */
  save: oc.input(base.extend({ locale, rules: z.array(conductRule).max(40) })).output(conductView),
  /** Roda uma situação com um agente, sem efeito nenhum. */
  try: oc.input(base.extend({ locale, scenarioId: z.string().max(80), agentId: z.uuid() })).output(conductTrial),
  publish: oc.input(base.extend({ locale })).output(conductView),
};
