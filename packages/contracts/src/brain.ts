import { oc } from "@orpc/contract";
import { z } from "zod";
import { runStatus } from "./agents.ts";
import { entityKind, mapFact, mapLink } from "./map.ts";

/**
 * Cérebro da empresa (specs 097 e 101): fontes, uma página por entidade com o recibo de cada fato, pergunta sem modelo e saúde. Ler,
 * perguntar e enviar exigem `agents.run`; reler e retirar, `agents.manage`.
 */
const at = z.iso.datetime({ offset: true });
const id = z.object({ id: z.string() });
export const FILE_LIMIT = 10_000_000;
export const brainSource = z.object({
  id: z.uuid(),
  kind: z.enum(["file", "text", "web"]),
  name: z.string(),
  url: z.string().nullable(),
  characters: z.number().int(),
  parts: z.number().int(),
  createdBy: z.uuid(),
  createdAt: at,
  readings: z.array(z.object({ part: z.number().int(), runId: z.uuid(), status: runStatus })),
});
const pageRef = z.object({ id: z.uuid(), name: z.string() });
export const brainIssue = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["empty", "isolated", "large"]), page: pageRef }),
  z.object({ kind: z.literal("similar"), page: pageRef, other: pageRef }),
  z.object({ kind: z.literal("conflict"), page: pageRef, label: z.string(), values: z.array(z.string()) }),
  z.object({ kind: z.literal("unread"), source: pageRef, parts: z.number().int() }),
]);
export const brainOverview = z.object({
  sources: z.array(brainSource),
  pages: z.array(
    z.object({
      id: z.uuid(),
      kind: entityKind,
      name: z.string(),
      facts: z.number().int(),
      links: z.number().int(),
      updatedAt: at,
    }),
  ),
  health: z.array(brainIssue),
  /** O agente que lê as fontes; nasce com a primeira. */
  curator: z.object({ id: z.uuid(), name: z.string(), model: z.string() }).nullable(),
});
export const brainReceipt = z.object({
  sourceId: z.uuid(),
  source: z.string(),
  part: z.number().int(),
  quote: z.string(),
});
export const brainPage = z.object({
  id: z.uuid(),
  kind: entityKind,
  name: z.string(),
  facts: z.array(mapFact.omit({ entityId: true }).extend({ receipts: z.array(brainReceipt) })),
  links: z.array(
    mapLink.omit({ fromId: true, toId: true }).extend({
      outgoing: z.boolean(),
      other: pageRef.extend({ kind: entityKind }),
      receipts: z.array(brainReceipt),
    }),
  ),
  /** Para dizer que agente propôs. */
  agents: z.array(pageRef),
});
const sourceRef = z.object({ id: z.uuid(), name: z.string(), part: z.number().int() });
export const brainAnswer = z.object({
  pages: z.array(
    z.object({
      id: z.uuid(),
      kind: entityKind,
      name: z.string(),
      via: z.object({ from: z.string(), relation: z.string() }).nullable(),
      facts: z.array(z.object({ text: z.string(), sources: z.array(sourceRef) })),
      links: z.array(z.object({ relation: z.string(), outgoing: z.boolean(), id: z.uuid(), name: z.string() })),
    }),
  ),
  passages: z.array(
    z.object({
      sourceId: z.uuid(),
      source: z.string(),
      part: z.number().int(),
      heading: z.string().nullable(),
      content: z.string(),
    }),
  ),
  missing: z.array(z.string()),
  read: z.number().int(),
  total: z.number().int(),
});
export type BrainSource = z.infer<typeof brainSource>;
export type BrainIssue = z.infer<typeof brainIssue>;
export type BrainOverview = z.infer<typeof brainOverview>;
export type BrainReceipt = z.infer<typeof brainReceipt>;
export type BrainPage = z.infer<typeof brainPage>;
export type BrainAnswer = z.infer<typeof brainAnswer>;

/** Motivos de `UNREADABLE_SOURCE`, em `data.problem`. */
export const SOURCE_PROBLEMS = ["unsupported", "empty", "protected", "broken", "too_large", "timeout"] as const;
export type SourceProblem = (typeof SOURCE_PROBLEMS)[number];

const added = z.object({ id: z.uuid(), parts: z.number().int() });
export const brainContract = {
  get: oc.output(brainOverview),
  page: oc.input(id).output(brainPage),
  ask: oc.input(z.object({ question: z.string().trim().min(2).max(500) })).output(brainAnswer),
  addText: oc
    .input(z.object({ name: z.string().trim().min(1).max(200), text: z.string().trim().min(1).max(500_000) }))
    .output(added),
  addFile: oc.input(z.object({ file: z.file().min(1).max(FILE_LIMIT) })).output(added),
  addPage: oc.input(z.object({ url: z.string().trim().min(1).max(2048) })).output(added),
  reread: oc.input(id).output(added),
  remove: oc.input(id).output(z.object({ id: z.uuid(), facts: z.number().int(), links: z.number().int() })),
};
