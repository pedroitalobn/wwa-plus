import { Effect } from "effect";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import type { SecretBox } from "../web/types.ts";
import { urlProblem } from "../web/url.ts";
import { WEBHOOK_EVENTS, type WebhookQueue, type WebhookSender } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const unavailable = (cause: unknown) => new Unavailable({ cause });
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: unavailable });

/** HMAC-SHA256 em hexadecimal (Web Crypto). */
export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await globalThis.crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Cabeçalho `WWA-Signature: t=<segundos>,v1=<hmac(t + "." + corpo)>` (mesmo desenho que os receptores já conhecem). */
export const signWebhook = async (secret: string, body: string, at: Date) => {
  const t = Math.floor(at.getTime() / 1000);
  return `t=${t},v1=${await hmacHex(secret, `${t}.${body}`)}`;
};

/**
 * Cria o endpoint no workspace e ambiente do contexto. O segredo de assinatura volta só aqui; fica cifrado pelo cofre. Fora de
 * produção, `allowInternal` aceita destinos internos (receptor local de teste).
 */
export const createWebhookEndpoint = (
  deps: { store: TenancyStore; box: SecretBox; allowInternal: boolean },
  ctx: TenantContext,
  input: { url: string; events: readonly string[] },
) =>
  Effect.gen(function* () {
    const problem = urlProblem(input.url);
    if (problem === "invalid" || (problem === "internal" && !deps.allowInternal)) {
      return yield* Effect.fail(new InvalidInput({ field: "url" }));
    }
    if (!deps.allowInternal && !input.url.startsWith("https://"))
      return yield* Effect.fail(new InvalidInput({ field: "url" }));
    const events = [...new Set(input.events)].sort();
    if (events.length === 0 || !events.every((e) => (WEBHOOK_EVENTS as readonly string[]).includes(e))) {
      return yield* Effect.fail(new InvalidInput({ field: "events" }));
    }
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const secret = `whsec_${[...bytes].map((b) => BASE62[b % 62]).join("")}`;
    const secretSealed = yield* Effect.tryPromise({ try: () => deps.box.seal(secret), catch: unavailable });
    const endpoint = yield* inTenant(deps.store, ctx, async (tx) => {
      const created = await tx.insertWebhookEndpoint({ url: input.url, events, secretSealed });
      await tx.appendAudit({
        action: "webhook.created",
        targetType: "webhook",
        targetId: created.id,
        data: { events },
      });
      return created;
    });
    return { endpoint, secret };
  });

export const listWebhooks = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => ({
    endpoints: await tx.listWebhookEndpoints(),
    deliveries: await tx.listWebhookDeliveries(50),
  }));

export const deleteWebhookEndpoint = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, async (tx) => {
      const done = await tx.deleteWebhookEndpoint(id);
      if (done) await tx.appendAudit({ action: "webhook.deleted", targetType: "webhook", targetId: id });
      return done;
    });
    if (!ok) return yield* Effect.fail(new NotFound());
    return { id };
  });

/** Reenvio manual: a entrega volta para a fila agora (mesmo id de evento; o receptor deduplica). */
export const redeliverWebhook = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const ok = yield* inTenant(store, ctx, (tx) => tx.redeliverWebhook(id));
    if (!ok) return yield* Effect.fail(new NotFound());
    return { id };
  });

/**
 * Uma rodada do despachante: pega entregas vencidas, abre o segredo, assina e envia; 2xx é entregue, o resto volta para a fila com
 * espera crescente (no banco). Nunca lança: falha de uma entrega não para as outras.
 */
export async function dispatchWebhooks(deps: {
  queue: WebhookQueue;
  box: SecretBox;
  sender: WebhookSender;
  now?: () => Date;
  batch?: number;
}): Promise<number> {
  const now = deps.now ?? (() => new Date());
  const claimed = await deps.queue.claim(deps.batch ?? 20);
  await Promise.all(
    claimed.map(async (d) => {
      try {
        const secret = await deps.box.open(d.secretSealed);
        const body = JSON.stringify(d.payload);
        const { status } = await deps.sender.send({
          url: d.url,
          body,
          headers: {
            "content-type": "application/json",
            "user-agent": "WWA+ Webhooks",
            "wwa-webhook-id": d.eventId,
            "wwa-event": d.eventType,
            "wwa-signature": await signWebhook(secret, body, now()),
          },
        });
        const ok = status >= 200 && status < 300;
        await deps.queue.result(d.id, { ok, statusCode: status, error: ok ? null : `HTTP ${status}` });
      } catch (error) {
        await deps.queue
          .result(d.id, {
            ok: false,
            statusCode: null,
            error: error instanceof Error ? error.message : "falha no envio",
          })
          .catch(() => undefined);
      }
    }),
  );
  return claimed.length;
}
