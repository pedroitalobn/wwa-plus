import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentArea, runClosing, runStatus } from "./agents.ts";

/** Time ao vivo (spec 125): a projeção dos eventos reais. `team` exige `agents.run`; `tv` exige `live.tv` e nunca traz conteúdo. */
const ref = z.object({ kind: z.enum(["agent", "person"]), id: z.uuid() });
const at = z.iso.datetime({ offset: true });

export const liveAgent = z.object({
  agentId: z.uuid(),
  memberId: z.uuid().nullable(),
  name: z.string(),
  area: agentArea,
  status: runStatus.nullable(),
  closing: runClosing.nullable(),
  task: z.string().nullable(),
  since: at.nullable(),
  active: z.number().int(),
  waiting: z.number().int(),
});
export const liveEdge = z.object({
  kind: z.enum(["request", "delegation", "delivery", "approval"]),
  from: ref,
  to: ref,
  count: z.number().int(),
  queue: z.number().int(),
  oldestWaitingAt: at.nullable(),
  lastAt: at,
  bottleneck: z.boolean(),
});
export const liveTeam = z.object({
  at,
  windowMinutes: z.number().int(),
  redacted: z.boolean(),
  agents: z.array(liveAgent),
  people: z.array(z.object({ userId: z.uuid(), name: z.string() })),
  edges: z.array(liveEdge),
  indicators: z.object({
    tasksLastHour: z.number().int(),
    active: z.number().int(),
    waitingApprovals: z.number().int(),
    blocked: z.number().int(),
  }),
});
export type LiveAgent = z.infer<typeof liveAgent>;
export type LiveEdge = z.infer<typeof liveEdge>;
export type LiveTeam = z.infer<typeof liveTeam>;

export const liveContract = {
  team: oc.output(liveTeam),
  tv: oc.output(liveTeam),
};
