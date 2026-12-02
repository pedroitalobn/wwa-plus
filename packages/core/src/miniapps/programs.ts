import { Effect } from "effect";
import { Forbidden, InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { blocksPublication, sensitiveFindings } from "./checks.ts";

/**
 * Mini apps (specs 122 e 123). Ler e usar exigem `agents.run`; aprovar capacidades e decidir uma publicação exigem `agents.manage`. A
 * ponte do runtime passa por aqui: só capacidade do manifesto atual e aprovada, sempre com quem está vendo.
 */
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

export const listMiniApps = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listMiniApps());

export const getMiniApp = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const found = yield* inTenant(store, ctx, (tx) => tx.getMiniApp(id));
    if (found === null) return yield* Effect.fail(new NotFound());
    const current = found.versions.find((v) => v.version === found.app.currentVersion);
    // O manifesto atual está aprovado quando as capacidades aprovadas são exatamente as dele.
    const approved =
      current !== undefined &&
      found.app.approvedCapabilities !== null &&
      sameSet(found.app.approvedCapabilities, current.capabilities);
    return { ...found, approved };
  });

/** Aprova as capacidades do manifesto atual (doc 31: a pessoa aprova o que o app pode fazer). */
export const approveMiniApp = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    const found = yield* getMiniApp(store, ctx, id);
    const current = found.versions.find((v) => v.version === found.app.currentVersion);
    if (current === undefined) return yield* Effect.fail(new NotFound());
    return yield* inTenant(store, ctx, async (tx) => {
      const app = await tx.approveMiniApp(id, current.capabilities);
      await tx.appendAudit({
        action: "mini_app.capabilities_approved",
        targetType: "mini_app",
        targetId: id,
        data: { version: current.version, capabilities: [...current.capabilities] },
      });
      return app;
    });
  });

/**
 * A ponte do runtime: o app pede `capacidade.método` e a plataforma aplica a regra. Capacidade fora do manifesto aprovado não existe.
 */
export const callMiniApp = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; capability: string; method: string; args: unknown },
) =>
  Effect.gen(function* () {
    const found = yield* getMiniApp(store, ctx, input.id);
    const caps = found.approved ? (found.app.approvedCapabilities ?? []) : [];
    if (!caps.includes(input.capability)) return yield* Effect.fail(new Forbidden());
    const key = `${input.capability}.${input.method}`;
    if (key === "quem_ve.get") {
      const reach = yield* Effect.tryPromise({
        try: () => store.reach(ctx.userId),
        catch: (cause) => new Unavailable({ cause }),
      });
      return { name: reach?.user.name ?? "", visitor: false };
    }
    if (key === "banco.list") {
      const rows = yield* inTenant(store, ctx, (tx) => tx.listMiniAppData(input.id));
      return rows.map((r) => ({
        id: r.id,
        data: r.data,
        createdAt: r.createdAt.toISOString(),
        visitor: r.publicationId !== null,
      }));
    }
    if (key === "banco.insert") {
      const data = input.args;
      if (typeof data !== "object" || data === null || Array.isArray(data) || JSON.stringify(data).length > 10_000)
        return yield* Effect.fail(new InvalidInput({ field: "args" }));
      const row = yield* inTenant(store, ctx, (tx) => tx.insertMiniAppData(input.id, data as Record<string, unknown>));
      return { id: row.id };
    }
    return yield* Effect.fail(new InvalidInput({ field: "method" }));
  });

const newToken = () => {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

/**
 * Pede a publicação fora da empresa (spec 123): link com validade, pendente até uma pessoa aprovar; a checagem de dados sensíveis olha o
 * código publicado e os registros do banco do app e fica guardada no pedido.
 */
export const requestPublication = (store: TenancyStore, ctx: TenantContext, input: { id: string; days: number }) =>
  Effect.gen(function* () {
    if (!Number.isInteger(input.days) || input.days < 1 || input.days > 90)
      return yield* Effect.fail(new InvalidInput({ field: "days" }));
    const found = yield* getMiniApp(store, ctx, input.id);
    if (!found.approved) return yield* Effect.fail(new InvalidInput({ field: "capabilities" }));
    const current = found.versions.find((v) => v.version === found.app.currentVersion);
    if (current === undefined) return yield* Effect.fail(new NotFound());
    return yield* inTenant(store, ctx, async (tx) => {
      const rows = await tx.listMiniAppData(input.id);
      const findings = sensitiveFindings([
        { where: "código", text: current.source },
        ...rows.map((r, i) => ({ where: `registro ${i + 1}`, text: JSON.stringify(r.data) })),
      ]);
      const publication = await tx.insertPublication({
        appId: input.id,
        version: current.version,
        token: newToken(),
        expiresAt: new Date(Date.now() + input.days * 86_400_000),
        findings,
      });
      await tx.appendAudit({
        action: "mini_app.publication_requested",
        targetType: "mini_app",
        targetId: input.id,
        data: { publicationId: publication.id, version: current.version, findings: findings.length },
      });
      return publication;
    });
  });

/**
 * Decide a publicação: sem desfazer, então uma pessoa aprova vendo a checagem. Segredo bloqueia; outro achado só passa com a confirmação
 * explícita de que pode sair. Publicação ativa pode ser revogada a qualquer momento.
 */
export const decidePublication = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { id: string; decision: "approve" | "reject" | "revoke"; confirmFindings: boolean },
) =>
  Effect.gen(function* () {
    if (!UUID.test(input.id)) return yield* Effect.fail(new NotFound());
    const r = yield* inTenant(store, ctx, async (tx) => {
      const current = await tx.getPublication(input.id);
      if (current === null) return "not_found" as const;
      const from = input.decision === "revoke" ? "active" : "pending";
      if (current.status !== from) return "state" as const;
      if (input.decision === "approve") {
        if (blocksPublication(current.findings)) return "blocked" as const;
        if (current.findings.length > 0 && !input.confirmFindings) return "confirm" as const;
      }
      const status = input.decision === "approve" ? "active" : input.decision === "reject" ? "rejected" : "revoked";
      const updated = await tx.setPublicationStatus(input.id, status);
      await tx.appendAudit({
        action: `mini_app.publication_${status}`,
        targetType: "mini_app",
        targetId: current.appId,
        data: { publicationId: input.id, findings: current.findings.length },
      });
      return updated;
    });
    if (r === "not_found" || r === null) return yield* Effect.fail(new NotFound());
    if (r === "state") return yield* Effect.fail(new InvalidInput({ field: "status" }));
    if (r === "blocked") return yield* Effect.fail(new InvalidInput({ field: "findings" }));
    if (r === "confirm") return yield* Effect.fail(new InvalidInput({ field: "confirmFindings" }));
    return r;
  });

const TOKEN = /^[A-Za-z0-9_-]{32,64}$/;

/** Visitante de fora: abre o app publicado. Link inexistente, vencido, revogado ou ainda pendente dão o mesmo `NotFound`. */
export const openPublicMiniApp = (store: TenancyStore, token: string) =>
  Effect.gen(function* () {
    if (!TOKEN.test(token)) return yield* Effect.fail(new NotFound());
    const app = yield* Effect.tryPromise({
      try: () => store.publicMiniApp(token),
      catch: (cause) => new Unavailable({ cause }),
    });
    if (app === null) return yield* Effect.fail(new NotFound());
    return app;
  });

/** A ponte do visitante: só `banco.insert` (registro marcado com a publicação) e `quem_ve.get` (visitante, sem identidade). */
export const callPublicMiniApp = (
  store: TenancyStore,
  input: { token: string; capability: string; method: string; args: unknown },
) =>
  Effect.gen(function* () {
    const app = yield* openPublicMiniApp(store, input.token);
    if (!app.capabilities.includes(input.capability)) return yield* Effect.fail(new Forbidden());
    const key = `${input.capability}.${input.method}`;
    if (key === "quem_ve.get") return { name: null, visitor: true };
    if (key === "banco.list") return [];
    if (key !== "banco.insert") return yield* Effect.fail(new Forbidden());
    const data = input.args;
    if (typeof data !== "object" || data === null || Array.isArray(data) || JSON.stringify(data).length > 10_000)
      return yield* Effect.fail(new InvalidInput({ field: "args" }));
    const r = yield* Effect.tryPromise({
      try: () => store.publicMiniAppSubmit(input.token, data as Record<string, unknown>),
      catch: (cause) => new Unavailable({ cause }),
    });
    if (r === "not_found") return yield* Effect.fail(new NotFound());
    if (r === "forbidden") return yield* Effect.fail(new Forbidden());
    if (r === "invalid") return yield* Effect.fail(new InvalidInput({ field: "args" }));
    return { id: r.id };
  });
