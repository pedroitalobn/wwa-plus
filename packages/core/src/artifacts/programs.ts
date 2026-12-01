import { Effect } from "effect";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { type DocumentExporter, EXPORTS, type ExportFormat } from "./types.ts";

/**
 * Artefatos de tipo (spec 121). Ler, comentar e exportar exigem `agents.run` (comentar pede um ajuste ao agente). O comentário por trecho
 * vira uma execução do agente com o pedido de revisão; a versão que ela grava aplica o comentário.
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const listArtifacts = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listArtifacts());

export const getArtifact = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const found = yield* inTenant(store, ctx, (tx) => tx.getArtifact(id));
    if (found === null) return yield* Effect.fail(new NotFound());
    return found;
  });

/** O pedido de revisão que vai ao agente: o trecho, o comentário e o conteúdo atual. */
export const revisionTask = (input: { id: string; title: string; excerpt: string; body: string; content: string }) =>
  `Revise o artefato ${input.id} ("${input.title}"). Trecho: «${input.excerpt}». Comentário: ${input.body}\n\n---\n${input.content}`;

export const commentArtifact = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; excerpt: string; body: string },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.id)) return yield* Effect.fail(new NotFound());
    const excerpt = input.excerpt.trim();
    const body = input.body.trim();
    if (excerpt.length < 1 || excerpt.length > 1000) return yield* Effect.fail(new InvalidInput({ field: "excerpt" }));
    if (body.length < 1 || body.length > 2000) return yield* Effect.fail(new InvalidInput({ field: "body" }));
    const r = yield* inTenant(store, ctx, async (tx) => {
      const found = await tx.getArtifact(input.id);
      if (found === null) return "not_found" as const;
      const current = found.versions.find((v) => v.version === found.artifact.currentVersion);
      if (current === undefined || !current.content.includes(excerpt)) return "no_excerpt" as const;
      const run = await tx.insertRun({
        agentId: found.artifact.agentId,
        input: revisionTask({ id: input.id, title: found.artifact.title, excerpt, body, content: current.content }),
        budgetMicros: null,
        doneWhen: null,
      });
      if (run === null) return "not_found" as const;
      const comment = await tx.insertArtifactComment({
        artifactId: input.id,
        version: current.version,
        excerpt,
        body,
        runId: run.id,
      });
      await tx.appendAudit({
        action: "artifact.commented",
        targetType: "artifact",
        targetId: input.id,
        data: { version: current.version, runId: run.id },
      });
      return { comment, run };
    });
    if (r === "not_found") return yield* Effect.fail(new NotFound());
    if (r === "no_excerpt") return yield* Effect.fail(new InvalidInput({ field: "excerpt" }));
    return r;
  });

const MIME: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "artefato";

/** Exporta uma versão (a atual, se não disser qual) no formato de escritório do tipo. */
export const exportArtifact = (
  store: TenancyStore,
  ctx: TenantContext,
  exporter: DocumentExporter,
  input: { id: string; version: number | null; format: ExportFormat },
) =>
  Effect.gen(function* () {
    const found = yield* getArtifact(store, ctx, input.id);
    const version = found.versions.find((v) => v.version === (input.version ?? found.artifact.currentVersion));
    if (version === undefined) return yield* Effect.fail(new NotFound());
    if (!EXPORTS[found.artifact.kind].includes(input.format))
      return yield* Effect.fail(new InvalidInput({ field: "format" }));
    const doc = {
      title: found.artifact.title,
      kind: found.artifact.kind,
      markdown: version.content,
      version: version.version,
    };
    const bytes = yield* Effect.tryPromise({
      try: () => (input.format === "pdf" ? exporter.pdf(doc) : exporter.pptx(doc)),
      catch: (cause) => new Unavailable({ cause }),
    });
    yield* inTenant(store, ctx, (tx) =>
      tx.appendAudit({
        action: "artifact.exported",
        targetType: "artifact",
        targetId: input.id,
        data: { version: version.version, format: input.format },
      }),
    );
    return {
      fileName: `${slug(found.artifact.title)}-v${version.version}.${input.format}`,
      mime: MIME[input.format],
      bytes,
    };
  });
