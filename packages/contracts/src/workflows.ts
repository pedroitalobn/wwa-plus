import { oc } from "@orpc/contract";
import { z } from "zod";
import { runStatus } from "./agents.ts";
import { conductFinding } from "./conduct.ts";
import { routineKind } from "./insights.ts";

const at = z.iso.datetime();
const text = z.string().trim().min(1).max(2000);

/** Quando o workflow começa (spec 139). `text` é a frase do cartão; `subject`, o nome do que chega ("pedido"). */
const triggerBase = { text: z.string().trim().min(1).max(300), subject: z.string().trim().min(1).max(60) };
export const workflowTrigger = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("manual"), ...triggerBase }),
  z.object({ kind: z.literal("event"), ...triggerBase }),
  z.object({
    kind: z.literal("schedule"),
    ...triggerBase,
    schedule: z.object({
      kind: routineKind,
      atTime: z.string().nullable(),
      weekday: z.number().int().min(0).max(6).nullable(),
      everyHours: z.number().int().min(1).max(168).nullable(),
      timezone: z.string().min(1).max(64),
    }),
  }),
]);
export type WorkflowTrigger = z.infer<typeof workflowTrigger>;

/** Um cartão: uma tarefa ou um "se / senão". `agentId` vazio espera a pessoa escolher quem faz. */
export type WorkflowStep = { readonly id: string; readonly text: string; readonly agentId: string | null } & (
  | { readonly kind: "task" }
  | { readonly kind: "decision"; readonly yes: readonly WorkflowStep[]; readonly no: readonly WorkflowStep[] }
);
const stepBase = { id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), text, agentId: z.uuid().nullable() };
export const workflowStep: z.ZodType<WorkflowStep, WorkflowStep> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("task"), ...stepBase }),
    z.object({
      kind: z.literal("decision"),
      ...stepBase,
      yes: z.array(workflowStep).max(30),
      no: z.array(workflowStep).max(30),
    }),
  ]),
);
export const workflowDefinition = z.object({
  trigger: workflowTrigger,
  steps: z.array(workflowStep).max(30).readonly(),
});
export type WorkflowDefinition = z.infer<typeof workflowDefinition>;

export const workflowStop = z.object({
  reason: z.enum(["step_failed", "unclear_answer", "no_agent", "no_person"]),
  stepId: z.string(),
});
export const workflowRunStatus = z.enum(["running", "completed", "stopped", "canceled"]);
export const workflowRun = z.object({
  id: z.uuid(),
  version: z.number().int(),
  definition: workflowDefinition,
  data: z.string(),
  startedBy: z.enum(["manual", "schedule", "event"]),
  status: workflowRunStatus,
  output: z.string().nullable(),
  stop: workflowStop.nullable(),
  createdAt: at,
  finishedAt: at.nullable(),
  steps: z.array(
    z.object({
      stepId: z.string(),
      runId: z.uuid(),
      agentId: z.uuid(),
      status: runStatus,
      output: z.string().nullable(),
    }),
  ),
});
export type WorkflowRun = z.infer<typeof workflowRun>;

export const workflow = z.object({
  id: z.uuid(),
  name: z.string(),
  version: z.number().int(),
  definition: workflowDefinition,
  /** A versão que começa; `null` = desligado. Pode ser mais antiga que a que está sendo editada. */
  activeVersion: z.number().int().nullable(),
  /** A última versão simulada até o fim: só ela pode ser ligada. */
  simulatedVersion: z.number().int().nullable(),
  nextRunAt: at.nullable(),
  /** Já existe um endereço para outro sistema chamar; o segredo só aparece ao criar. */
  hasAddress: z.boolean(),
  updatedAt: at,
});
export type Workflow = z.infer<typeof workflow>;

export const workflowDetail = workflow.extend({
  /** O que falta resolver antes de simular. */
  issues: z.array(z.object({ kind: z.enum(["no_agent", "no_steps"]), stepId: z.string().nullable() })),
  /** A mesma definição escrita em TypeScript. */
  code: z.string(),
  versions: z.array(z.object({ version: z.number().int(), name: z.string(), createdBy: z.uuid(), createdAt: at })),
  runs: z.array(workflowRun),
});
export type WorkflowDetail = z.infer<typeof workflowDetail>;

export const workflowSimulation = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("step"),
    step: z.object({
      stepId: z.string(),
      output: z.string(),
      /** O que o agente faria. Nada disso roda. */
      actions: z.array(
        z.object({
          tool: z.string(),
          arguments: z.record(z.string(), z.unknown()),
          approval: z.boolean(),
          conduct: conductFinding.nullable(),
        }),
      ),
      /** O que o agente quis dizer e uma regra da empresa barrou (spec 073). */
      barred: z.array(z.object({ text: z.string(), conduct: conductFinding })),
      model: z.string(),
      demo: z.boolean(),
      costUsd: z.number(),
    }),
  }),
  z.object({ state: z.literal("finished"), output: z.string().nullable() }),
  z.object({ state: z.literal("stopped"), stop: workflowStop }),
]);
export type WorkflowSimulation = z.infer<typeof workflowSimulation>;

const byId = z.object({ id: z.uuid() });
const data = z.string().max(20_000);
const version = z.number().int().min(1);

/** Workflows descritos em uma frase (spec 139). Editar exige `agents.manage`; ver e começar, `agents.run`. */
export const workflowsContract = {
  list: oc.output(
    z.array(workflow.extend({ lastRun: workflowRun.pick({ id: true, status: true, createdAt: true }).nullable() })),
  ),
  get: oc.input(byId).output(workflowDetail),
  /** Da frase aos cartões. Nasce desligado. */
  create: oc
    .input(
      z.object({
        objective: z.string().trim().min(8).max(2000),
        locale: z.enum(["pt-BR", "en", "es"]),
        timezone: z.string().min(1).max(64),
      }),
    )
    .output(z.object({ id: z.uuid(), by: z.enum(["model", "guide"]) })),
  /** Grava a próxima versão. `version` é a que a pessoa estava vendo: outra no lugar responde CONFLICT. */
  save: oc
    .input(byId.extend({ version, name: z.string().trim().min(1).max(120), definition: workflowDefinition }))
    .output(workflowDetail),
  revert: oc.input(byId.extend({ version, to: version })).output(workflowDetail),
  /** O próximo cartão da simulação, dado o que já saiu. Não grava execução nem roda ferramenta. */
  simulate: oc
    .input(
      byId.extend({
        version,
        data,
        results: z.array(z.object({ stepId: z.string().max(40), output: z.string().max(100_000) })).max(30),
      }),
    )
    .output(workflowSimulation),
  change: oc.input(byId.extend({ action: z.enum(["activate", "deactivate", "delete"]) })).output(byId),
  /** Cria ou troca o endereço que outro sistema chama. O segredo só volta aqui. */
  createAddress: oc.input(byId).output(z.object({ secret: z.string() })),
  start: oc.input(byId.extend({ data })).output(z.object({ runId: z.uuid() })),
  cancelRun: oc.input(z.object({ runId: z.uuid() })).output(z.object({ runId: z.uuid() })),
};
