import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Skills (specs 148 e 149): adicionar por link, arquivo ou Batedor, cartão com licença, segurança e custo de contexto, ativar em agentes
 * e uma busca só. Ler e buscar exigem `agents.run`; adicionar, ativar, apagar e pedir ao Batedor exigem `agents.manage`.
 */
const badge = z.enum(["verified", "batedor", "community", "company"]);
export const skillCard = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  instructions: z.string(),
  sourceKind: z.enum(["link", "file", "batedor"]),
  sourceUrl: z.string().nullable(),
  author: z.string().nullable(),
  license: z.string().nullable(),
  licenseOk: z.boolean(),
  badge,
  tools: z.array(z.object({ name: z.string(), undo: z.enum(["one_click", "cleanup", "none"]).nullable() })),
  permissions: z.array(z.string()),
  contextTokens: z.number().int(),
  findings: z.array(z.string()),
  status: z.enum(["ready", "candidate", "blocked"]),
  batedorQuery: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  agentIds: z.array(z.uuid()),
});
export type SkillCard = z.infer<typeof skillCard>;

const hit = z.object({
  kind: z.enum(["skill", "agent", "gallery"]),
  id: z.uuid(),
  title: z.string(),
  detail: z.string(),
  badge,
});
export type SearchHit = z.infer<typeof hit>;

export const skillsContract = {
  list: oc.output(z.array(skillCard)),
  search: oc
    .input(z.object({ query: z.string().max(300) }))
    .output(z.object({ company: z.array(hit), gallery: z.array(hit), market: z.array(hit) })),
  importLink: oc.input(z.object({ url: z.url().max(2000) })).output(skillCard),
  importFile: oc
    .input(z.object({ fileName: z.string().min(1).max(200), content: z.string().min(1).max(50000) }))
    .output(skillCard),
  setAgent: oc
    .input(z.object({ agentId: z.string(), skillId: z.string(), enabled: z.boolean() }))
    .output(z.object({ skillId: z.string() })),
  remove: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
  /** Batedor sob demanda: candidatos do mercado convertidos, não verificados. */
  batedor: oc.input(z.object({ query: z.string().trim().min(3).max(300) })).output(z.array(skillCard)),
};
