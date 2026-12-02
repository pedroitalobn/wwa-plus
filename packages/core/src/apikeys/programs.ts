import { Effect } from "effect";
import { isPermission } from "../authz/catalog.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });

/** SHA-256 em hexadecimal (Web Crypto). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Segredo `wwa_<ambiente>_` + 43 caracteres base62 (≈ 256 bits). */
function newSecret(environment: string): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(43));
  return `wwa_${environment}_${[...bytes].map((b) => BASE62[b % 62]).join("")}`;
}

/** Cria a chave no workspace e ambiente do contexto (quem chama já passou por `api_keys.manage`). O segredo só volta aqui. */
export const createApiKey = (
  store: TenancyStore,
  ctx: TenantContext,
  input: { name: string; scopes: readonly string[] },
) =>
  Effect.gen(function* () {
    const name = input.name.trim();
    const scopes = [...new Set(input.scopes)].sort();
    if (name.length < 1 || name.length > 80) return yield* Effect.fail(new InvalidInput({ field: "name" }));
    if (scopes.length === 0 || !scopes.every(isPermission))
      return yield* Effect.fail(new InvalidInput({ field: "scopes" }));
    const secret = newSecret(ctx.environment);
    const secretHash = yield* Effect.promise(() => sha256Hex(secret));
    const key = yield* inTenant(store, ctx, async (tx) => {
      const created = await tx.insertApiKey({ name, prefix: secret.slice(0, 16), secretHash, scopes });
      await tx.appendAudit({
        action: "api_key.created",
        targetType: "api_key",
        targetId: created.id,
        data: { scopes },
      });
      return created;
    });
    return { key, secret };
  });

export const listApiKeys = (store: TenancyStore, ctx: TenantContext) => inTenant(store, ctx, (tx) => tx.listApiKeys());

export const revokeApiKey = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const done = yield* inTenant(store, ctx, async (tx) => {
      const ok = await tx.revokeApiKey(id);
      if (ok) await tx.appendAudit({ action: "api_key.revoked", targetType: "api_key", targetId: id });
      return ok;
    });
    if (!done) return yield* Effect.fail(new NotFound());
    return { id };
  });

/**
 * Escrita idempotente (spec 007, FR-004): mesma chave e mesmo corpo devolvem a resposta guardada; corpo diferente ou chamada ainda em
 * andamento dão `Conflict`. Se a operação falhar, o registro é desfeito e a próxima tentativa roda de novo.
 */
export const withIdempotency = <E>(
  store: TenancyStore,
  ctx: TenantContext,
  input: { apiKeyId: string; key: string; requestHash: string },
  run: Effect.Effect<{ status: number; body: unknown }, E>,
) =>
  Effect.gen(function* () {
    const begin = yield* inTenant(store, ctx, (tx) => tx.idempotencyBegin(input));
    if (begin.state === "replay") return { status: begin.status, body: begin.body, replayed: true };
    if (begin.state !== "new") return yield* Effect.fail(new Conflict());
    const result = yield* run.pipe(
      Effect.tapError(() =>
        inTenant(store, ctx, (tx) => tx.idempotencyAbandon({ apiKeyId: input.apiKeyId, key: input.key })),
      ),
    );
    yield* inTenant(store, ctx, (tx) =>
      tx.idempotencyFinish({ apiKeyId: input.apiKeyId, key: input.key, status: result.status, body: result.body }),
    );
    return { ...result, replayed: false };
  });
