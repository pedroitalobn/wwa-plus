import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentArea, agentRun, doneWhen } from "./agents.ts";

/**
 * Painéis de ROI e consumo (specs 141 e 142), agenda (spec 141) e biblioteca de arquivos (spec 143). Ler exige `agents.run`; mudar a
 * linha de base, as rotinas e apagar arquivos exige `agents.manage`. Valores em micro-dólares e sempre estimativa.
 */
const at = z.iso.datetime({ offset: true });
const bucket = {
  runs: z.number().int(),
  delivered: z.number().int(),
  needsReview: z.number().int(),
  failed: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  spentMicros: z.number().int(),
};
const modelBucket = {
  runs: z.number().int(),
  turns: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  spentMicros: z.number().int(),
};
export const roiBaseline = z.object({
  area: agentArea,
  minutesPerDelivery: z.number().int(),
  hourlyCostMicros: z.number().int(),
});
export const insightsPanel = z.object({
  days: z.number().int(),
  total: z.object(bucket),
  byAgent: z.array(z.object({ agentId: z.uuid(), area: agentArea, ...bucket })),
  /** Por fornecedor de modelo, com a parte de cada agente (spec 142); `unknown` quando o turno não registrou o modelo. */
  byVendor: z.array(
    z.object({
      vendor: z.string(),
      ...modelBucket,
      agents: z.array(z.object({ agentId: z.uuid(), ...modelBucket })),
    }),
  ),
  /** Por modelo pedido e o que o fornecedor disse que respondeu; `review` separa a revisão cruzada (spec 132) do trabalho. */
  byModel: z.array(
    z.object({
      vendor: z.string(),
      model: z.string(),
      answered: z.string().nullable(),
      review: z.boolean(),
      ...modelBucket,
    }),
  ),
  /** O que cada revisor pegou; `alone`: problemas que só ele apontou. */
  reviewers: z.array(
    z.object({
      model: z.string(),
      reviews: z.number().int(),
      problems: z.number().int(),
      alone: z.number().int(),
      spentMicros: z.number().int(),
    }),
  ),
  byArea: z.array(
    z.object({
      area: agentArea,
      ...bucket,
      baseline: roiBaseline.nullable(),
      hoursSaved: z.number().nullable(),
      valueMicros: z.number().int().nullable(),
      roi: z.number().nullable(),
    }),
  ),
  byDay: z.array(z.object({ day: z.string(), ...bucket })),
  baselines: z.array(roiBaseline),
});
export type InsightsPanel = z.infer<typeof insightsPanel>;

export const insightsContract = {
  panel: oc.input(z.object({ days: z.number().int().min(1).max(90).default(7) })).output(insightsPanel),
  setBaseline: oc
    .input(
      z.object({
        area: agentArea,
        minutesPerDelivery: z.number().int().min(1).max(10000),
        hourlyCostUsd: z.number().min(0).max(100000),
      }),
    )
    .output(z.object({ area: agentArea })),
};

export const routineKind = z.enum(["daily", "weekly", "hourly"]);
export const agentRoutine = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  task: z.string(),
  kind: routineKind,
  atTime: z.string().nullable(),
  weekday: z.number().int().nullable(),
  everyHours: z.number().int().nullable(),
  timezone: z.string(),
  nextRunAt: at,
  paused: z.boolean(),
  doneWhen: doneWhen.nullable(),
  /** `brain_curation`: a passada noturna do Curador (spec 117). */
  purpose: z.enum(["task", "brain_curation"]),
  createdBy: z.uuid(),
  createdAt: at,
});
export type AgentRoutine = z.infer<typeof agentRoutine>;

export const agendaContract = {
  get: oc.output(z.object({ routines: z.array(agentRoutine), runs: z.array(agentRun) })),
  create: oc
    .input(
      z.object({
        agentId: z.string(),
        task: z.string().trim().min(1).max(2000),
        kind: routineKind,
        atTime: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .nullable()
          .optional(),
        weekday: z.number().int().min(0).max(6).nullable().optional(),
        everyHours: z.number().int().min(1).max(168).nullable().optional(),
        timezone: z.string().min(1).max(64),
        doneWhen: doneWhen.nullable().optional(),
      }),
    )
    .output(agentRoutine),
  change: oc
    .input(z.object({ id: z.string(), action: z.enum(["pause", "resume", "delete"]) }))
    .output(z.object({ id: z.string() })),
  runNow: oc.input(z.object({ id: z.string() })).output(agentRun),
};

export const agentFile = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  runId: z.uuid().nullable(),
  name: z.string(),
  mime: z.string(),
  sizeBytes: z.number().int(),
  createdAt: at,
});
export type AgentFile = z.infer<typeof agentFile>;

export const filesContract = {
  list: oc
    .input(z.object({ agentId: z.string().nullable().optional(), query: z.string().max(200).nullable().optional() }))
    .output(
      z.object({
        files: z.array(agentFile),
        storage: z.object({
          totalBytes: z.number().int(),
          byAgent: z.array(z.object({ agentId: z.uuid(), bytes: z.number().int() })),
        }),
      }),
    ),
  get: oc.input(z.object({ id: z.string() })).output(agentFile.extend({ content: z.string() })),
  remove: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
};
