import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentRun, runStatus } from "./agents.ts";

/** Visões de convivência (spec 134). Tudo exige `agents.run`. */
export const doneForMeItem = z.object({
  run: agentRun,
  agentName: z.string(),
  hasReceipt: z.boolean(),
  group: z.enum(["waiting", "in_progress", "done", "other"]),
});
export const agentStats = z.object({
  agentId: z.uuid(),
  memberId: z.uuid().nullable(),
  name: z.string(),
  total: z.number().int(),
  delivered: z.number().int(),
  failed: z.number().int(),
  escalated: z.number().int(),
  active: z.number().int(),
  waiting: z.number().int(),
  spentMicros: z.number().int(),
  lastStatus: runStatus.nullable(),
  lastRunAt: z.iso.datetime({ offset: true }).nullable(),
});
export const memberActivity = z.object({
  memberId: z.uuid(),
  kind: z.enum(["person", "agent"]),
  agentId: z.uuid().nullable(),
  current: z.string().nullable(),
  inProgress: z.number().int(),
  waiting: z.number().int(),
  deliveredToday: z.number().int(),
});
export type DoneForMeItem = z.infer<typeof doneForMeItem>;
export type AgentStats = z.infer<typeof agentStats>;
export type MemberActivity = z.infer<typeof memberActivity>;

export const viewsContract = {
  doneForMe: oc.output(
    z.object({
      items: z.array(doneForMeItem),
      totals: z.object({
        waiting: z.number().int(),
        inProgress: z.number().int(),
        done: z.number().int(),
        spentMicros: z.number().int(),
      }),
    }),
  ),
  myAgents: oc.output(z.array(agentStats)),
  activity: oc.output(z.array(memberActivity)),
};
