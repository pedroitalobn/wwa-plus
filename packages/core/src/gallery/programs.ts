import { Effect } from "effect";
import { DEFAULT_TOOLS } from "../harness/tools.ts";
import { isAgentArea } from "../harness/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import type { GalleryItemRecord, GalleryVersionRecord } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

/** A versão aprovada mais recente (a vitrine nunca oferece versão sem revisão). */
export function latestApproved(item: GalleryItemRecord): GalleryVersionRecord | null {
  const approved = item.versions.filter((v) => v.reviewStatus === "approved");
  const parts = (v: string) => v.split(".").map(Number);
  approved.sort((a, b) => {
    const [x, y] = [parts(a.version), parts(b.version)];
    for (let i = 0; i < 3; i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    return 0;
  });
  return approved[0] ?? null;
}

/** Procura por área e por texto (título e resumo em qualquer idioma); só itens com versão aprovada. */
export const listGallery = (
  store: TenancyStore,
  ctx: TenantContext,
  filter: { area?: string | null | undefined; query?: string | null | undefined },
) =>
  inTenant(store, ctx, (tx) => tx.listGalleryItems()).pipe(
    Effect.map((items) => {
      const query = (filter.query ?? "").trim().toLowerCase();
      return items.filter((item) => {
        if (latestApproved(item) === null) return false;
        if (filter.area != null && filter.area !== "" && item.area !== filter.area) return false;
        if (query === "") return true;
        const text = [...Object.values(item.title), ...Object.values(item.summary)].join(" ").toLowerCase();
        return text.includes(query);
      });
    }),
  );

/** Detalhe com todas as versões, o estado de revisão de cada uma e as execuções gravadas. */
export const getGalleryItem = (store: TenancyStore, ctx: TenantContext, slug: string) =>
  Effect.gen(function* () {
    const items = yield* inTenant(store, ctx, (tx) => tx.listGalleryItems());
    const item = items.find((i) => i.slug === slug);
    if (item === undefined) return yield* Effect.fail(new NotFound());
    return item;
  });

/** Replicar (quem chama já passou por `agents.manage`): só versão aprovada; cria o agente e o recibo, auditado. */
export const installGalleryVersion = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { versionId: string; name: string },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.versionId)) return yield* Effect.fail(new NotFound());
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) return yield* Effect.fail(new InvalidInput({ field: "name" }));
    const result = yield* inTenant(store, ctx, async (tx) => {
      const items = await tx.listGalleryItems();
      const item = items.find((i) => i.versions.some((v) => v.id === input.versionId));
      const version = item?.versions.find((v) => v.id === input.versionId);
      if (item === undefined || version === undefined) return "not_found" as const;
      if (version.reviewStatus !== "approved") return "not_approved" as const;
      const agent = await tx.insertAgent({
        name,
        instructions: version.package.instructions,
        // Pacote feito com o modelo de demonstração segue o time do workspace (spec 131).
        model: version.package.model.startsWith("simulated/") ? "team/default" : version.package.model,
        area: isAgentArea(item.area) ? item.area : "atendimento",
      });
      const permissions = version.package.tools.map((tool) => ({
        tool,
        undo: DEFAULT_TOOLS.find((t) => t.spec.name === tool)?.spec.undo ?? ("none" as const),
      }));
      const receipt = await tx.insertGalleryInstallation({
        itemId: item.id,
        versionId: version.id,
        version: version.version,
        packageHash: version.packageHash,
        agentId: agent.id,
        permissions,
      });
      await tx.appendAudit({
        action: "gallery.installed",
        targetType: "agent",
        targetId: agent.id,
        data: { item: item.slug, version: version.version, packageHash: version.packageHash, permissions },
      });
      return { agent, receipt, item };
    });
    if (result === "not_found") return yield* Effect.fail(new NotFound());
    if (result === "not_approved") return yield* Effect.fail(new Conflict());
    return result;
  });

export const listGalleryInstallations = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listGalleryInstallations());
