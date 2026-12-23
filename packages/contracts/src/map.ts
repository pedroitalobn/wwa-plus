import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentArea, runStatus } from "./agents.ts";

/**
 * Mapa Vivo (spec 100): lente Conhecimento (entidades, fatos e ligações com recibo) e lente Trabalho (agentes que trabalham em cada
 * entidade). Ler e afirmar exigem `agents.run`; decidir propostas de agentes exige `agents.manage`.
 */
export const entityKind = z.enum(["cliente", "produto", "contrato", "processo", "pessoa", "fornecedor", "politica"]);
const at = z.iso.datetime({ offset: true });
const receipt = {
  status: z.enum(["accepted", "proposed", "rejected"]),
  /** `document`: veio de uma fonte do Cérebro (spec 097). */
  sourceKind: z.enum(["person", "agent", "document"]),
  sourceId: z.uuid(),
  runId: z.uuid().nullable(),
  createdAt: at,
};
export const mapEntity = z.object({ id: z.uuid(), kind: entityKind, name: z.string(), createdAt: at });
export const mapFact = z.object({ id: z.uuid(), entityId: z.uuid(), text: z.string(), ...receipt });
export const mapLink = z.object({ id: z.uuid(), fromId: z.uuid(), toId: z.uuid(), relation: z.string(), ...receipt });
export const mapWork = z.object({
  entityId: z.uuid(),
  agentId: z.uuid(),
  runId: z.uuid(),
  status: runStatus,
  task: z.string(),
  active: z.boolean(),
});
export const livingMap = z.object({
  entities: z.array(mapEntity),
  facts: z.array(mapFact),
  links: z.array(mapLink),
  agents: z.array(z.object({ id: z.uuid(), name: z.string(), area: agentArea })),
  work: z.array(mapWork),
});
export type MapEntity = z.infer<typeof mapEntity>;
export type MapFact = z.infer<typeof mapFact>;
export type MapLink = z.infer<typeof mapLink>;
export type MapWork = z.infer<typeof mapWork>;
export type LivingMap = z.infer<typeof livingMap>;

export const mapContract = {
  get: oc.output(livingMap),
  addEntity: oc
    .input(
      z.object({
        kind: entityKind,
        name: z.string().trim().min(1).max(120),
        fact: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .output(mapEntity),
  addLink: oc
    .input(z.object({ fromId: z.string(), relation: z.string().trim().min(1).max(80), toId: z.string() }))
    .output(mapLink),
  decide: oc
    .input(z.object({ kind: z.enum(["fact", "link"]), id: z.string(), decision: z.enum(["accepted", "rejected"]) }))
    .output(z.object({ id: z.string() })),
};
