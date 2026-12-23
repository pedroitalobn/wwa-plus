import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentArea, autonomy, workKind } from "./agents.ts";
import { modelPick, modelRecommendation, modelTeam } from "./models.ts";

/** Criação de agente pelo objetivo (spec 138). Nada é gravado: o agente só nasce em `agents.create`. Exige `agents.manage`. */
export const audience = z.enum(["customers", "team", "me"]);
export type Audience = z.infer<typeof audience>;

export const agentDraft = z.object({
  name: z.string(),
  area: agentArea,
  work: workKind,
  does: z.array(z.string()),
  instructions: z.string(),
  firstTasks: z.array(z.string()),
  /** As respostas que valeram: as da pessoa ou as sugeridas. */
  answers: z.object({ audience, autonomy, style: modelTeam }),
  questions: z.array(
    z.object({
      id: z.enum(["audience", "autonomy", "style"]),
      options: z.array(z.string()),
      suggested: z.string(),
    }),
  ),
  /** Apps de `mcp.catalog` úteis para este objetivo. */
  appIds: z.array(z.string()),
  /** Quem escreveu: um modelo conectado ou as regras. */
  by: z.enum(["model", "guide"]),
  recommendation: modelRecommendation,
});
export type AgentDraft = z.infer<typeof agentDraft>;

export const agentTrial = z.object({
  /** `null`: nenhum modelo de verdade conectado. */
  reply: z.string().nullable(),
  pick: modelPick.nullable(),
  model: z.string().nullable(),
  costUsd: z.number(),
});
export type AgentTrial = z.infer<typeof agentTrial>;

export const builderContract = {
  draft: oc
    .input(
      z.object({
        objective: z.string().trim().min(8).max(2000),
        answers: z.object({
          audience: audience.optional(),
          autonomy: autonomy.optional(),
          style: modelTeam.optional(),
        }),
        locale: z.enum(["pt-BR", "en", "es"]),
      }),
    )
    .output(agentDraft),
  /** Uma resposta de teste, sem ferramentas. */
  try: oc
    .input(
      z.object({
        instructions: z.string().max(20000),
        model: z.string().min(3).max(120),
        area: agentArea,
        work: workKind,
        message: z.string().trim().min(1).max(4000),
      }),
    )
    .output(agentTrial),
};
