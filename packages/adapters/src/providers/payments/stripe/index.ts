import { createHmac, timingSafeEqual } from "node:crypto";
import type { CheckoutResult, PaymentProvider, ProviderEvent, SubscriptionRef } from "@wwa/core";

/**
 * Stripe por REST (spec 005, R1): Checkout em modo de assinatura com preço em linha (USD, mensal), consulta do checkout no retorno e
 * avisos por webhook assinado (`Stripe-Signature`). Sem SDK: `fetch` com formulário. Nenhum tipo da Stripe sai daqui.
 */
export interface StripeOptions {
  /** Chave secreta (`sk_test_…`/`sk_live_…`). No ambiente da nuvem a credencial pode ser injetada pelo proxy. */
  readonly secretKey: string;
  /** Segredo do endpoint de webhook (`whsec_…`); sem ele, todo aviso é recusado. */
  readonly webhookSecret?: string | undefined;
  readonly apiUrl?: string;
  readonly fetch?: typeof fetch;
  readonly now?: () => Date;
  /** Tolerância do carimbo de tempo do aviso (segundos). */
  readonly toleranceSeconds?: number;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : null;
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const date = (seconds: number | null) => (seconds === null ? null : new Date(seconds * 1000));
const idOf = (v: unknown) => str(v) ?? str(obj(v)?.id);

const metadataOf = (v: unknown): SubscriptionRef | null => {
  const m = obj(v);
  const organizationId = str(m?.wwa_organization_id);
  const planKey = str(m?.wwa_plan);
  const holderUserId = str(m?.wwa_holder_user_id);
  return organizationId && planKey && holderUserId ? { organizationId, planKey, holderUserId } : null;
};

/** Período da assinatura: no topo (versões antigas da API) ou no primeiro item (versões novas). */
const periodOf = (subscription: Json | null) => {
  const item = obj((obj(subscription?.items)?.data as unknown[] | undefined)?.[0]);
  return {
    start: date(num(subscription?.current_period_start) ?? num(item?.current_period_start)),
    end: date(num(subscription?.current_period_end) ?? num(item?.current_period_end)),
  };
};

function form(values: Record<string, string | number>): string {
  return Object.entries(values)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
}

export function createStripePayments(options: StripeOptions): PaymentProvider {
  const api = options.apiUrl ?? "https://api.stripe.com";
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const tolerance = options.toleranceSeconds ?? 300;

  async function call(method: "GET" | "POST", path: string, body?: string): Promise<Json | null> {
    const response = await doFetch(`${api}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${options.secretKey}`,
        ...(body === undefined ? {} : { "content-type": "application/x-www-form-urlencoded" }),
      },
      ...(body === undefined ? {} : { body }),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`stripe respondeu ${response.status}`);
    return obj(await response.json());
  }

  function verify(rawBody: string, header: string | null): boolean {
    if (options.webhookSecret === undefined || header === null) return false;
    const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
    const t = Number(parts.find(([k]) => k === "t")?.[1]);
    if (!Number.isFinite(t) || Math.abs(now().getTime() / 1000 - t) > tolerance) return false;
    const expected = createHmac("sha256", options.webhookSecret).update(`${t}.${rawBody}`).digest();
    return parts
      .filter(([k, v]) => k === "v1" && typeof v === "string" && /^[0-9a-f]{64}$/.test(v))
      .some(([, v]) => timingSafeEqual(Buffer.from(v, "hex"), expected));
  }

  return {
    id: "stripe",
    async createCheckout(input) {
      const meta = {
        wwa_organization_id: input.organizationId,
        wwa_plan: input.plan.key,
        wwa_holder_user_id: input.holderUserId,
      };
      const separator = input.successUrl.includes("?") ? "&" : "?";
      const session = await call(
        "POST",
        "/v1/checkout/sessions",
        form({
          mode: "subscription",
          success_url: `${input.successUrl}${separator}session={CHECKOUT_SESSION_ID}`,
          cancel_url: input.cancelUrl,
          customer_email: input.holderEmail,
          client_reference_id: input.organizationId,
          "line_items[0][quantity]": 1,
          "line_items[0][price_data][currency]": "usd",
          "line_items[0][price_data][unit_amount]": input.plan.priceUsdCents,
          "line_items[0][price_data][recurring][interval]": "month",
          "line_items[0][price_data][product_data][name]": `WWA+ ${input.plan.name}`,
          ...Object.fromEntries(Object.entries(meta).map(([k, v]) => [`metadata[${k}]`, v])),
          ...Object.fromEntries(Object.entries(meta).map(([k, v]) => [`subscription_data[metadata][${k}]`, v])),
        }),
      );
      const sessionId = str(session?.id);
      const url = str(session?.url);
      if (sessionId === null || url === null) throw new Error("stripe não devolveu a sessão de checkout");
      return { sessionId, url };
    },

    async getCheckout(sessionId): Promise<CheckoutResult | null> {
      if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
      const session = await call("GET", `/v1/checkout/sessions/${sessionId}?expand[]=subscription`);
      if (session === null) return null;
      const subscription = obj(session.subscription);
      const period = periodOf(subscription);
      const status =
        session.status === "complete" &&
        (session.payment_status === "paid" || session.payment_status === "no_payment_required")
          ? "paid"
          : session.status === "expired"
            ? "expired"
            : "open";
      return {
        status,
        metadata: metadataOf(session.metadata),
        customerId: idOf(session.customer),
        subscriptionId: idOf(session.subscription),
        cycleStart: period.start,
        cycleEnd: period.end,
      };
    },

    async parseEvent(rawBody, signature): Promise<ProviderEvent | null> {
      if (!verify(rawBody, signature)) return null;
      const event = obj(JSON.parse(rawBody));
      const id = str(event?.id) ?? "";
      const data = obj(obj(event?.data)?.object);
      if (event?.type === "invoice.paid" && data !== null) {
        // Versões novas da API: assinatura em parent.subscription_details; antigas: no topo da fatura.
        const details = obj(obj(data.parent)?.subscription_details) ?? obj(data.subscription_details);
        const metadata = metadataOf(details?.metadata);
        const subscriptionId = idOf(details?.subscription) ?? idOf(data.subscription);
        const line = obj((obj(data.lines)?.data as unknown[] | undefined)?.[0]);
        const start = date(num(obj(line?.period)?.start));
        const end = date(num(obj(line?.period)?.end));
        if (metadata === null || subscriptionId === null || start === null || end === null)
          return { id, type: "ignored" };
        return {
          id,
          type: "renewed",
          metadata,
          customerId: idOf(data.customer),
          subscriptionId,
          cycleStart: start,
          cycleEnd: end,
        };
      }
      if (event?.type === "customer.subscription.deleted" && data !== null) {
        const metadata = metadataOf(data.metadata);
        const subscriptionId = str(data.id);
        if (metadata === null || subscriptionId === null) return { id, type: "ignored" };
        return { id, type: "canceled", metadata, subscriptionId };
      }
      return { id, type: "ignored" };
    },
  };
}
