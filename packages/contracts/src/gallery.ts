import { oc } from "@orpc/contract";
import { z } from "zod";
import { agent } from "./agents.ts";

/** Galeria (spec 137): listar e ver exigem `agents.run`; replicar, `agents.manage`. */
const localized = z.record(z.string(), z.string());
export const recordedRun = z.object({ input: z.string(), steps: z.array(z.string()), output: z.string() });
export const galleryVersion = z.object({
  id: z.uuid(),
  version: z.string(),
  /** SHA-256 (hex) do pacote. */
  packageHash: z.string(),
  reviewStatus: z.enum(["pending", "approved", "rejected"]),
  reviewReason: z.string().nullable(),
  reviewedBy: z.string().nullable(),
  reviewedAt: z.iso.datetime({ offset: true }).nullable(),
  changelog: localized,
  model: z.string(),
  tools: z.array(z.string()),
  /** Execuções gravadas por idioma: experimentar sem instalar e sem gastar tokens. */
  recordedRuns: z.record(z.string(), z.array(recordedRun)),
});
export const galleryItem = z.object({
  id: z.uuid(),
  slug: z.string(),
  area: z.string(),
  publisher: z.string(),
  title: localized,
  summary: localized,
  /** A versão aprovada mais recente (a vitrine nunca oferece versão sem revisão). */
  latest: galleryVersion.nullable(),
});
export const galleryReceipt = z.object({
  id: z.uuid(),
  itemId: z.uuid(),
  version: z.string(),
  packageHash: z.string(),
  agentId: z.uuid(),
  permissions: z.array(z.object({ tool: z.string(), undo: z.enum(["one_click", "cleanup", "none"]) })),
  installedBy: z.uuid(),
  installedAt: z.iso.datetime({ offset: true }),
});
export type GalleryItem = z.infer<typeof galleryItem>;
export type GalleryVersion = z.infer<typeof galleryVersion>;
export type GalleryReceipt = z.infer<typeof galleryReceipt>;

export const galleryContract = {
  list: oc
    .input(
      z.object({ area: z.string().max(40).nullable().optional(), query: z.string().max(120).nullable().optional() }),
    )
    .output(z.array(galleryItem)),
  item: oc
    .input(z.object({ slug: z.string().max(80) }))
    .output(galleryItem.extend({ versions: z.array(galleryVersion) })),
  install: oc
    .input(z.object({ versionId: z.string(), name: z.string().trim().min(1).max(80) }))
    .output(z.object({ agent, receipt: galleryReceipt })),
  installations: oc.output(z.array(galleryReceipt)),
};
