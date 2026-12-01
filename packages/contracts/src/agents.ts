import { oc } from "@orpc/contract";
import { z } from "zod";

/** Agentes do workspace e ambiente selecionados (spec 010). Criar exige `agents.manage`; listar e executar, `agents.run`. */
export const agent = z.object({
  id: z.uuid(),
  name: z.string(),
  instructions: z.string(),
  model: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
});

export const runStatus = z.enum([
  "queued",
  "running",
  "awaiting_approval",
  "completed",
  "failed",
  "canceled",
  "escalated",
]);

/** Por que a execução parou e precisa da pessoa (spec 043). Valores em micro-dólares. */
export const runEscalation = z.discriminatedUnion("reason", [
  z.object({ reason: z.literal("budget"), spentMicros: z.number().int(), budgetMicros: z.number().int() }),
  z.object({
    reason: z.literal("repeated_result"),
    tool: z.string(),
    arguments: z.record(z.string(), z.unknown()),
    result: z.string(),
    attempts: z.number().int(),
  }),
]);

export const agentRun = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  input: z.string(),
  status: runStatus,
  output: z.string().nullable(),
  error: z.string().nullable(),
  /** Quantas vezes um trabalhador pegou a execução (mais de 1 = retomada depois de uma queda). */
  claims: z.number().int(),
  /** Teto de gasto e gasto estimado, em micro-dólares (spec 043). */
  budgetMicros: z.number().int().nullable(),
  spentMicros: z.number().int(),
  escalation: runEscalation.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const agentRunEvent = z.object({
  seq: z.number().int(),
  kind: z.string(),
  data: z.unknown(),
  at: z.iso.datetime({ offset: true }),
  /** Só em eventos `receipt`: a assinatura confere com a chave pública da plataforma (spec 111); `null` nos demais. */
  verified: z.boolean().nullable(),
});

/** Pedido de aprovação de uma ação sem desfazer (spec 111). */
export const runApproval = z.object({
  id: z.uuid(),
  runId: z.uuid(),
  callId: z.string(),
  tool: z.string(),
  arguments: z.record(z.string(), z.unknown()),
  requestedAt: z.iso.datetime({ offset: true }),
});
export type RunApproval = z.infer<typeof runApproval>;

/** Listar exige `agents.run`; decidir, `agents.manage`. */
export const approvalsContract = {
  list: oc.output(z.array(runApproval)),
  decide: oc
    .input(z.object({ id: z.string(), decision: z.enum(["approved", "refused"]) }))
    .output(z.object({ id: z.string(), decision: z.enum(["approved", "refused"]) })),
};

export type Agent = z.infer<typeof agent>;
export type AgentRun = z.infer<typeof agentRun>;
export type AgentRunEvent = z.infer<typeof agentRunEvent>;
export type RunEscalation = z.infer<typeof runEscalation>;

export const agentsContract = {
  list: oc.output(z.object({ agents: z.array(agent), models: z.array(z.string()) })),
  create: oc
    .input(
      z.object({
        name: z.string().trim().min(1).max(80),
        instructions: z.string().max(20000),
        model: z.string().min(3).max(120),
      }),
    )
    .output(agent),
};

export const runsContract = {
  list: oc.output(z.array(agentRun)),
  start: oc
    .input(
      z.object({
        agentId: z.string(),
        input: z.string().trim().min(1).max(20000),
        /** Teto de gasto em dólares (opcional): a execução para e escala ao alcançá-lo. */
        budgetUsd: z.number().positive().max(1000).nullable().optional(),
      }),
    )
    .output(agentRun),
  get: oc.input(z.object({ id: z.string() })).output(agentRun.extend({ events: z.array(agentRunEvent) })),
  cancel: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
};
