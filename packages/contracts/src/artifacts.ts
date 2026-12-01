import { oc } from "@orpc/contract";
import { z } from "zod";
import { agentRun } from "./agents.ts";

/**
 * Artefatos de tipo (spec 121): documento, relatório e apresentação com versões, comentários por trecho que voltam ao agente e a
 * exportação para formatos de escritório. Tudo exige `agents.run`.
 */
const at = z.iso.datetime({ offset: true });
export const artifactKind = z.enum(["documento", "relatorio", "apresentacao"]);
export const artifact = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  runId: z.uuid().nullable(),
  kind: artifactKind,
  title: z.string(),
  currentVersion: z.number().int(),
  createdAt: at,
  updatedAt: at,
  exports: z.array(z.enum(["pdf", "pptx"])),
});
export const artifactVersion = z.object({
  version: z.number().int(),
  content: z.string(),
  authorKind: z.enum(["agent", "person"]),
  authorId: z.uuid(),
  runId: z.uuid().nullable(),
  note: z.string().nullable(),
  createdAt: at,
});
export const artifactComment = z.object({
  id: z.uuid(),
  version: z.number().int(),
  excerpt: z.string(),
  body: z.string(),
  createdBy: z.uuid(),
  status: z.enum(["open", "applied"]),
  appliedVersion: z.number().int().nullable(),
  runId: z.uuid().nullable(),
  createdAt: at,
});
export type Artifact = z.infer<typeof artifact>;
export type ArtifactVersion = z.infer<typeof artifactVersion>;
export type ArtifactComment = z.infer<typeof artifactComment>;

export const artifactsContract = {
  list: oc.output(z.array(artifact)),
  get: oc
    .input(z.object({ id: z.string() }))
    .output(z.object({ artifact, versions: z.array(artifactVersion), comments: z.array(artifactComment) })),
  /** O comentário volta ao agente como pedido de ajuste: devolve a execução que vai gravar a nova versão. */
  comment: oc
    .input(
      z.object({
        id: z.string(),
        excerpt: z.string().trim().min(1).max(1000),
        body: z.string().trim().min(1).max(2000),
      }),
    )
    .output(z.object({ comment: artifactComment, run: agentRun })),
  export: oc
    .input(
      z.object({
        id: z.string(),
        version: z.number().int().min(1).nullable().optional(),
        format: z.enum(["pdf", "pptx"]),
      }),
    )
    .output(z.object({ fileName: z.string(), mime: z.string(), base64: z.string() })),
};
