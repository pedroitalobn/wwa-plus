import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentArea } from "./agents.ts";

/**
 * Ajustes (spec 147): padrões dos agentes e memória. Ler exige `agents.run`; mudar exige `agents.manage`. Valores em dólar.
 */
const usd = z.number().positive().max(1000).nullable();
const at = z.iso.datetime({ offset: true });

export const agentDefaults = z.object({
  area: agentArea,
  runBudgetUsd: usd,
  /** Toda entrega do workspace passa por dois revisores (spec 132). */
  reviewDeliveries: z.boolean(),
  updatedAt: at.nullable(),
});
export const agentMemory = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  content: z.string(),
  source: z.enum(["agent", "person"]),
  /** "Sempre lembrar" (spec 170). */
  pinned: z.boolean(),
  createdBy: z.uuid(),
  createdAt: at,
  updatedAt: at,
});
export type AgentDefaults = z.infer<typeof agentDefaults>;
export type AgentMemory = z.infer<typeof agentMemory>;

export const settingsContract = {
  agentDefaults: oc.output(
    z.object({
      defaults: agentDefaults,
      agents: z.array(z.object({ id: z.uuid(), name: z.string(), area: agentArea, runBudgetUsd: usd })),
    }),
  ),
  setAgentDefaults: oc
    .input(z.object({ area: agentArea, runBudgetUsd: usd, reviewDeliveries: z.boolean().optional() }))
    .output(agentDefaults),
  /** `null` volta a seguir o padrão. */
  setAgentBudget: oc
    .input(z.object({ agentId: z.string(), runBudgetUsd: usd }))
    .output(z.object({ agentId: z.string() })),
};

const content = z.string().trim().min(1).max(2000);
export const memoryContract = {
  list: oc
    .input(z.object({ agentId: z.string().nullable().optional(), query: z.string().max(200).nullable().optional() }))
    .output(z.array(agentMemory)),
  add: oc.input(z.object({ agentId: z.string(), content })).output(agentMemory),
  correct: oc.input(z.object({ id: z.string(), content })).output(agentMemory),
  /** Marca ou desmarca "sempre lembrar". `BAD_REQUEST` quando o que está marcado não cabe mais. */
  pin: oc.input(z.object({ id: z.string(), pinned: z.boolean() })).output(agentMemory),
  remove: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
  /** "Esquecer" do titular: apaga o termo de todas as memórias do workspace e ambiente. */
  forget: oc.input(z.object({ term: z.string().trim().min(3).max(200) })).output(z.object({ count: z.number().int() })),
};
