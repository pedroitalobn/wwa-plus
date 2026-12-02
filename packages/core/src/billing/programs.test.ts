import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DEV_IDS, DEV_SEED } from "../tenancy/fixture.ts";
import { createMemoryTenancyStore } from "../tenancy/memory.ts";
import { resolveAuthorizedTenant } from "../tenancy/programs.ts";
import type { Identity } from "../tenancy/types.ts";
import { scrapePage } from "../web/programs.ts";
import type { SecretBox, WebScraper } from "../web/types.ts";
import { confirmCheckout, getBilling, handleProviderEvent, startCheckout } from "./programs.ts";
import type { CheckoutResult, PaymentProvider, ProviderEvent } from "./types.ts";

const CAIO = "00000000-0000-4000-8000-00000000cccc";
const ORG = DEV_IDS.alfaVarejo;
const seed = {
  ...DEV_SEED,
  users: [...DEV_SEED.users, { id: CAIO, name: "Caio Colaborador", email: "caio@alfa.example" }],
  organizations: DEV_SEED.organizations.map((o) => (o.id === ORG ? { ...o, members: [...o.members, CAIO] } : o)),
};
const ana: Identity = { userId: DEV_IDS.ana, via: "session" };
const caio: Identity = { userId: CAIO, via: "session" };

const ok = async <A, E>(e: Effect.Effect<A, E>): Promise<A> => {
  const r = await Effect.runPromise(Effect.result(e));
  if (r._tag !== "Success") throw new Error(JSON.stringify(r.failure));
  return r.success;
};
const tag = async <A, E>(e: Effect.Effect<A, E>) => {
  const r = await Effect.runPromise(Effect.result(e));
  return r._tag === "Failure" ? (r.failure as { _tag: string })._tag : "Success";
};

const box: SecretBox = { seal: async (v) => v, open: async (v) => v };
function scraperThat(fail = false): WebScraper {
  return {
    async scrape({ url }) {
      if (fail) throw new Error("caiu");
      return {
        url,
        finalUrl: url,
        status: 200,
        title: "t",
        markdown: "m",
        truncated: false,
        links: { internal: [], external: [] },
        durationMs: 1,
      };
    },
    testProxy: async () => ({ status: 200, durationMs: 1, sample: "" }),
  };
}

/** Provedor falso com checkouts e avisos controlados pelo teste. */
function fakeProvider() {
  const checkouts = new Map<string, CheckoutResult>();
  const events = new Map<string, ProviderEvent>();
  const provider: PaymentProvider = {
    id: "simulated",
    async createCheckout(input) {
      const id = `cs_${checkouts.size + 1}`;
      checkouts.set(id, {
        status: "open",
        metadata: { organizationId: input.organizationId, planKey: input.plan.key, holderUserId: input.holderUserId },
        customerId: null,
        subscriptionId: null,
        cycleStart: null,
        cycleEnd: null,
      });
      return { sessionId: id, url: `https://pay.test/${id}` };
    },
    getCheckout: async (id) => checkouts.get(id) ?? null,
    parseEvent: async (raw, signature) => (signature === "ok" ? (events.get(raw) ?? null) : null),
  };
  const pay = (id: string, start: Date, end: Date) => {
    const c = checkouts.get(id);
    if (c)
      checkouts.set(id, {
        ...c,
        status: "paid",
        customerId: "cus_1",
        subscriptionId: "sub_1",
        cycleStart: start,
        cycleEnd: end,
      });
  };
  return { provider, pay, events };
}

describe("cobrança (spec 005)", () => {
  it("toda organização começa no Free com 100 créditos e uma dona titular; só billing.manage vê", async () => {
    const store = createMemoryTenancyStore(seed);
    const view = await ok(getBilling(store, ana, ORG));
    expect(view.account).toMatchObject({ planKey: "free", holderUserId: DEV_IDS.ana, status: "active" });
    expect(view.balance).toBe(100);
    expect(view.plans.map((p) => [p.key, p.priceUsdCents, p.creditsPerCycle])).toEqual([
      ["free", 0, 100],
      ["pro", 2900, 2000],
      ["business", 9900, 10000],
    ]);
    expect(await tag(getBilling(store, caio, ORG))).toBe("Forbidden");
    expect(await tag(getBilling(store, { userId: DEV_IDS.bruno, via: "session" }, ORG))).toBe("NotFound");
  });

  it("raspar debita 1 crédito; falha devolve; sem saldo, recusa sem lançar", async () => {
    const store = createMemoryTenancyStore(seed);
    const ctx = await ok(resolveAuthorizedTenant(store, caio, DEV_IDS.atendimento, "live", "web.scrape"));
    const scrape = (fail = false) =>
      scrapePage({ store, scraper: scraperThat(fail), box }, ctx, {
        url: "https://example.com",
        proxyProfileId: null,
        timeoutMs: 5000,
      });
    await ok(scrape());
    expect((await ok(getBilling(store, ana, ORG))).balance).toBe(99);
    expect(await tag(scrape(true))).toBe("Unavailable");
    const after = await ok(getBilling(store, ana, ORG));
    expect(after.balance).toBe(99);
    expect(after.ledger.slice(0, 3).map((e) => [e.kind, e.amount, e.reason])).toEqual([
      ["refund", 1, "web.scrape"],
      ["consume", -1, "web.scrape"],
      ["consume", -1, "web.scrape"],
    ]);
    for (let i = 0; i < 99; i += 1) await ok(scrape());
    expect((await ok(getBilling(store, ana, ORG))).balance).toBe(0);
    expect(await tag(scrape())).toBe("CreditsExhausted");
    expect((await ok(getBilling(store, ana, ORG))).ledger[0]?.kind).toBe("consume");
  });

  it("ciclo do Free vencido: expira o saldo e concede o novo", async () => {
    let clock = new Date("2026-12-01T00:00:00Z");
    const store = createMemoryTenancyStore(seed, () => clock);
    const ctx = await ok(resolveAuthorizedTenant(store, caio, DEV_IDS.atendimento, "live", "web.scrape"));
    await ok(
      scrapePage({ store, scraper: scraperThat(), box }, ctx, {
        url: "https://example.com",
        proxyProfileId: null,
        timeoutMs: 5000,
      }),
    );
    clock = new Date("2027-01-01T00:00:00Z");
    const view = await ok(getBilling(store, ana, ORG));
    expect(view.balance).toBe(100);
    expect(view.account.cycleStart.toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(view.ledger.slice(0, 2).map((e) => [e.kind, e.amount])).toEqual([
      ["grant", 100],
      ["expire", -99],
    ]);
  });

  it("assinar o Pro: o retorno do checkout aplica uma vez; o aviso da mesma fatura não duplica; cancelar volta ao Free", async () => {
    const store = createMemoryTenancyStore(seed);
    const { provider, pay, events } = fakeProvider();
    const urls = { holderEmail: "ana@alfa.example", successUrl: "https://app/ok", cancelUrl: "https://app/no" };
    expect(await tag(startCheckout(store, provider, ana, ORG, { planKey: "free", ...urls }))).toBe("InvalidInput");
    expect(await tag(startCheckout(store, provider, caio, ORG, { planKey: "pro", ...urls }))).toBe("Forbidden");
    const session = await ok(startCheckout(store, provider, ana, ORG, { planKey: "pro", ...urls }));
    expect(await ok(confirmCheckout(store, provider, ana, ORG, session.sessionId))).toEqual({
      status: "open",
      applied: false,
    });

    const start = new Date("2026-12-01T00:00:00Z");
    const end = new Date("2027-01-01T00:00:00Z");
    pay(session.sessionId, start, end);
    expect(await ok(confirmCheckout(store, provider, ana, ORG, session.sessionId))).toEqual({
      status: "paid",
      applied: true,
    });
    expect(await ok(confirmCheckout(store, provider, ana, ORG, session.sessionId))).toEqual({
      status: "paid",
      applied: false,
    });
    const meta = { organizationId: ORG, planKey: "pro", holderUserId: DEV_IDS.ana };
    events.set("first-invoice", {
      id: "evt_1",
      type: "renewed",
      metadata: meta,
      customerId: "cus_1",
      subscriptionId: "sub_1",
      cycleStart: start,
      cycleEnd: end,
    });
    expect(await ok(handleProviderEvent(store, provider, "first-invoice", "ok"))).toBe("applied");
    let view = await ok(getBilling(store, ana, ORG));
    expect(view.account).toMatchObject({ planKey: "pro", provider: "simulated", holderUserId: DEV_IDS.ana });
    expect(view.balance).toBe(2000);
    expect(view.ledger.filter((e) => e.kind === "grant" && e.amount === 2000)).toHaveLength(1);

    expect(await ok(handleProviderEvent(store, provider, "first-invoice", "forjada"))).toBe("invalid");
    events.set("cancel", { id: "evt_2", type: "canceled", metadata: meta, subscriptionId: "sub_1" });
    await ok(handleProviderEvent(store, provider, "cancel", "ok"));
    view = await ok(getBilling(store, ana, ORG));
    expect(view.account.planKey).toBe("free");
    expect(view.balance).toBe(100);
  });
});
