import { createHmac } from "node:crypto";
import { ORPCError } from "@orpc/client";
import { createSimulatedPayments, createStripePayments } from "@wwa/adapters";
import {
  createMemoryTenancyStore,
  DEV_IDS,
  DEV_SEED,
  type HealthPort,
  type IdentityResolver,
  type PaymentProvider,
  type WebScraper,
} from "@wwa/core";
import { createWwaClient } from "@wwa/sdk";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const ORG = DEV_IDS.alfaVarejo;
const up = (kind: HealthPort["kind"]): HealthPort => ({ kind, check: async () => {} });
const identities: IdentityResolver = {
  resolve: async (headers) => {
    const hint = headers.get("x-wwa-dev-user");
    return hint === DEV_IDS.ana || hint === DEV_IDS.bruno ? { userId: hint, via: "dev" } : null;
  },
};
const scraper: WebScraper = {
  scrape: async ({ url }) => ({
    url,
    finalUrl: url,
    status: 200,
    title: "t",
    markdown: "m",
    truncated: false,
    links: { internal: [], external: [] },
    durationMs: 1,
  }),
  testProxy: async () => ({ status: 200, durationMs: 1, sample: "" }),
};

function setup(provider?: PaymentProvider & Partial<{ pay(id: string): boolean; abandon(id: string): boolean }>) {
  const app = createApp({
    ports: [up("database"), up("messaging")],
    config: { version: "1.0.0", environment: "development" },
    tenancy: { store: createMemoryTenancyStore(DEV_SEED), identities, devIdentities: null },
    web: { scraper, box: { seal: async (v) => v, open: async (v) => v } },
    ...(provider
      ? {
          billing: {
            provider,
            publicUrl: "http://app.test",
            ...(provider.pay && provider.abandon
              ? { simulated: { pay: provider.pay, abandon: provider.abandon } }
              : {}),
          },
        }
      : {}),
  });
  const ana = createWwaClient({
    baseUrl: "http://api.test",
    fetch: (r) => Promise.resolve(app.fetch(r)),
    selection: () => ({ devUserId: DEV_IDS.ana, workspaceId: DEV_IDS.atendimento, environment: "live" }),
  });
  return { app, ana };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "OK";
  } catch (error) {
    return error instanceof ORPCError ? error.code : `inesperado: ${String(error)}`;
  }
};

describe("cobrança pela API (spec 005)", () => {
  it("assina o Pro pelo provedor simulado, debita ao raspar e o Free bloqueia além da franquia", async () => {
    const sim = createSimulatedPayments({ publicUrl: "http://app.test" });
    const { ana } = setup(sim);
    expect((await ana.billing.get({ organizationId: ORG })).account.planKey).toBe("free");

    // Free: 100 raspagens passam, a 101ª é recusada com CREDITS_EXHAUSTED e nada é lançado.
    for (let i = 0; i < 100; i += 1) await ana.web.scrape({ url: "https://example.com" });
    expect(await codeOf(ana.web.scrape({ url: "https://example.com" }))).toBe("CREDITS_EXHAUSTED");
    const exhausted = await ana.billing.get({ organizationId: ORG });
    expect(exhausted.balance).toBe(0);
    expect(exhausted.ledger.filter((e) => e.kind === "consume")).toHaveLength(50); // a página traz os 50 mais recentes

    const { url } = await ana.billing.checkout({ organizationId: ORG, planKey: "pro" });
    const sessionId = new URL(url).searchParams.get("session") ?? "";
    expect(await ana.billing.confirm({ organizationId: ORG, sessionId })).toEqual({ status: "open", applied: false });
    expect(await ana.dev.payCheckout({ sessionId, outcome: "pay" })).toEqual({ ok: true });
    expect(await ana.billing.confirm({ organizationId: ORG, sessionId })).toEqual({ status: "paid", applied: true });
    expect(await ana.billing.confirm({ organizationId: ORG, sessionId })).toEqual({ status: "paid", applied: false });
    await ana.web.scrape({ url: "https://example.com" });
    const pro = await ana.billing.get({ organizationId: ORG });
    expect(pro.account).toMatchObject({ planKey: "pro", provider: "simulated", holderUserId: DEV_IDS.ana });
    expect(pro.balance).toBe(1999);
    expect(pro.ledger[0]).toMatchObject({ kind: "consume", amount: -1, reason: "web.scrape" });
    expect(await codeOf(ana.billing.checkout({ organizationId: ORG, planKey: "free" }))).toBe("BAD_REQUEST");
  });

  it("sem provedor: ver o plano funciona e assinar responde SERVICE_UNAVAILABLE", async () => {
    const { ana } = setup();
    expect((await ana.billing.get({ organizationId: ORG })).balance).toBe(100);
    expect(await codeOf(ana.billing.checkout({ organizationId: ORG, planKey: "pro" }))).toBe("SERVICE_UNAVAILABLE");
    expect(await codeOf(ana.dev.payCheckout({ sessionId: "x", outcome: "pay" }))).toBe("NOT_FOUND");
  });

  it("webhook da Stripe: aviso assinado renova o Pro; assinatura errada dá 400; outro provedor dá 404", async () => {
    const secret = `whsec_${"w".repeat(24)}`;
    const stripe = createStripePayments({ secretKey: "sk_test_x", webhookSecret: secret });
    const { app, ana } = setup(stripe);
    const period = { start: Math.floor(Date.now() / 1000), end: Math.floor(Date.now() / 1000) + 30 * 86400 };
    const body = JSON.stringify({
      id: "evt_1",
      type: "invoice.paid",
      data: {
        object: {
          customer: "cus_1",
          parent: {
            subscription_details: {
              subscription: "sub_1",
              metadata: { wwa_organization_id: ORG, wwa_plan: "business", wwa_holder_user_id: DEV_IDS.ana },
            },
          },
          lines: { data: [{ period }] },
        },
      },
    });
    const t = Math.floor(Date.now() / 1000);
    const signature = `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
    const post = (sig: string, provider = "stripe") =>
      app.request(`/api/billing/webhook/${provider}`, { method: "POST", body, headers: { "stripe-signature": sig } });
    expect((await post("t=1,v1=00")).status).toBe(400);
    expect((await post(signature, "asaas")).status).toBe(404);
    const ok = await post(signature);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ received: true, outcome: "applied" });
    expect((await post(signature)).status).toBe(200); // repetido: não concede de novo
    const view = await ana.billing.get({ organizationId: ORG });
    expect(view.account).toMatchObject({ planKey: "business", provider: "stripe" });
    expect(view.balance).toBe(10000);
  });
});
