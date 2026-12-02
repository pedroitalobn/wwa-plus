import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createStripePayments } from "./index.ts";

/**
 * Conformidade offline: um `fetch` falso devolve corpos no formato documentado da API da Stripe (checkout em modo assinatura, fatura
 * paga nas versões antiga e nova, assinatura cancelada). A verificação contra a Stripe real (modo de teste) depende da chave
 * (docs/99 #14 resolvida; segredo no ambiente).
 */
const NOW = new Date("2026-12-01T12:00:00Z");
const SECRET = `whsec_${"t".repeat(24)}`;
const META = {
  wwa_organization_id: "00000000-0000-4000-8000-0000000000a1",
  wwa_plan: "pro",
  wwa_holder_user_id: "00000000-0000-4000-8000-00000000aaaa",
};

function fakeFetch(responses: Record<string, { status: number; body: unknown }>) {
  const calls: { method: string; url: string; body: string | undefined; auth: string | null }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({
      method: init?.method ?? "GET",
      url,
      body: init?.body as string | undefined,
      auth: headers.get("authorization"),
    });
    const key = Object.keys(responses).find((k) => url.includes(k));
    const r = key === undefined ? { status: 404, body: {} } : responses[key];
    return new Response(JSON.stringify(r?.body), { status: r?.status ?? 404 });
  }) as typeof fetch;
  return { fn, calls };
}

const sign = (body: string, t = Math.floor(NOW.getTime() / 1000), secret = SECRET) =>
  `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

const plan = {
  key: "pro",
  name: "Pro",
  priceUsdCents: 2900,
  creditsPerCycle: 2000,
  limits: { organizations: 3, people: 10, agents: 10 },
};

describe("Stripe (spec 005)", () => {
  it("cria o checkout em modo assinatura, USD mensal, com os metadados na sessão e na assinatura", async () => {
    const { fn, calls } = fakeFetch({
      "/v1/checkout/sessions": {
        status: 200,
        body: { id: "cs_test_1", url: "https://checkout.stripe.com/c/cs_test_1" },
      },
    });
    const stripe = createStripePayments({ secretKey: "sk_test_x", fetch: fn, now: () => NOW });
    const out = await stripe.createCheckout({
      organizationId: META.wwa_organization_id,
      holderUserId: META.wwa_holder_user_id,
      holderEmail: "ana@alfa.example",
      plan,
      successUrl: "https://app.test/cobranca",
      cancelUrl: "https://app.test/cobranca?cancelado=1",
    });
    expect(out).toEqual({ sessionId: "cs_test_1", url: "https://checkout.stripe.com/c/cs_test_1" });
    const sent = new URLSearchParams(calls[0]?.body ?? "");
    expect(calls[0]?.auth).toBe("Bearer sk_test_x");
    expect(sent.get("mode")).toBe("subscription");
    expect(sent.get("success_url")).toBe("https://app.test/cobranca?sessao={CHECKOUT_SESSION_ID}");
    expect(sent.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe("2900");
    expect(sent.get("line_items[0][price_data][recurring][interval]")).toBe("month");
    expect(sent.get("metadata[wwa_plan]")).toBe("pro");
    expect(sent.get("subscription_data[metadata][wwa_organization_id]")).toBe(META.wwa_organization_id);
  });

  it("lê o checkout pago com o período no topo (API antiga) ou no item (API nova); id estranho nem consulta", async () => {
    const start = 1764590400;
    const end = 1767268800;
    for (const subscription of [
      { id: "sub_1", current_period_start: start, current_period_end: end },
      { id: "sub_1", items: { data: [{ current_period_start: start, current_period_end: end }] } },
    ]) {
      const { fn } = fakeFetch({
        "/v1/checkout/sessions/cs_test_1": {
          status: 200,
          body: {
            id: "cs_test_1",
            status: "complete",
            payment_status: "paid",
            metadata: META,
            customer: "cus_1",
            subscription,
          },
        },
      });
      const stripe = createStripePayments({ secretKey: "sk_test_x", fetch: fn });
      expect(await stripe.getCheckout("cs_test_1")).toEqual({
        status: "paid",
        metadata: { organizationId: META.wwa_organization_id, planKey: "pro", holderUserId: META.wwa_holder_user_id },
        customerId: "cus_1",
        subscriptionId: "sub_1",
        cycleStart: new Date(start * 1000),
        cycleEnd: new Date(end * 1000),
      });
    }
    const { fn, calls } = fakeFetch({});
    const stripe = createStripePayments({ secretKey: "sk_test_x", fetch: fn });
    expect(await stripe.getCheckout("../../v1/charges")).toBeNull();
    expect(calls).toHaveLength(0);
    expect(await stripe.getCheckout("cs_nao_existe")).toBeNull();
  });

  it("aceita só aviso assinado e recente; fatura paga (antiga e nova) renova, assinatura apagada cancela", async () => {
    const stripe = createStripePayments({ secretKey: "sk_test_x", webhookSecret: SECRET, now: () => NOW });
    const period = { start: 1764590400, end: 1767268800 };
    const oldShape = JSON.stringify({
      id: "evt_1",
      type: "invoice.paid",
      data: {
        object: {
          customer: "cus_1",
          subscription: "sub_1",
          subscription_details: { metadata: META },
          lines: { data: [{ period }] },
        },
      },
    });
    const newShape = JSON.stringify({
      id: "evt_2",
      type: "invoice.paid",
      data: {
        object: {
          customer: "cus_1",
          parent: { subscription_details: { subscription: "sub_1", metadata: META } },
          lines: { data: [{ period }] },
        },
      },
    });
    for (const [body, id] of [
      [oldShape, "evt_1"],
      [newShape, "evt_2"],
    ] as const) {
      expect(await stripe.parseEvent(body, sign(body))).toEqual({
        id,
        type: "renewed",
        metadata: { organizationId: META.wwa_organization_id, planKey: "pro", holderUserId: META.wwa_holder_user_id },
        customerId: "cus_1",
        subscriptionId: "sub_1",
        cycleStart: new Date(period.start * 1000),
        cycleEnd: new Date(period.end * 1000),
      });
    }
    expect(await stripe.parseEvent(oldShape, null)).toBeNull();
    expect(await stripe.parseEvent(oldShape, sign(oldShape, undefined, "whsec_outro"))).toBeNull();
    expect(await stripe.parseEvent(oldShape, sign(oldShape, Math.floor(NOW.getTime() / 1000) - 600))).toBeNull();
    expect(await stripe.parseEvent(`${oldShape} `, sign(oldShape))).toBeNull();

    const deleted = JSON.stringify({
      id: "evt_3",
      type: "customer.subscription.deleted",
      data: { object: { id: "sub_1", metadata: META } },
    });
    expect(await stripe.parseEvent(deleted, sign(deleted))).toMatchObject({
      id: "evt_3",
      type: "canceled",
      subscriptionId: "sub_1",
    });
    const other = JSON.stringify({ id: "evt_4", type: "charge.refunded", data: { object: {} } });
    expect(await stripe.parseEvent(other, sign(other))).toEqual({ id: "evt_4", type: "ignored" });
    expect(await createStripePayments({ secretKey: "x" }).parseEvent(deleted, sign(deleted))).toBeNull(); // sem segredo
  });

  it("erro do provedor vira falha da porta", async () => {
    const { fn } = fakeFetch({ "/v1/checkout/sessions": { status: 500, body: {} } });
    const stripe = createStripePayments({ secretKey: "sk_test_x", fetch: fn });
    await expect(
      stripe.createCheckout({
        organizationId: "o",
        holderUserId: "u",
        holderEmail: "e@x",
        plan,
        successUrl: "https://a",
        cancelUrl: "https://b",
      }),
    ).rejects.toThrow(/stripe respondeu 500/);
  });
});
