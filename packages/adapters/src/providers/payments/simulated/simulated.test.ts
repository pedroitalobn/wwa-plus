import { describe, expect, it } from "vitest";
import { createSimulatedPayments } from "./index.ts";

const plan = {
  key: "pro",
  name: "Pro",
  priceUsdCents: 2900,
  creditsPerCycle: 2000,
  limits: { organizations: 3, people: 10, agents: 10 },
};

describe("pagamento simulado", () => {
  it("abre o checkout numa página do app; pagar abre um ciclo; abandonar expira; avisos não existem", async () => {
    const sim = createSimulatedPayments({ publicUrl: "http://app.test", now: () => new Date("2026-12-01T00:00:00Z") });
    const input = {
      organizationId: "o",
      holderUserId: "u",
      holderEmail: "e@x",
      plan,
      successUrl: "http://app.test/cobranca",
      cancelUrl: "http://app.test/cobranca",
    };
    const a = await sim.createCheckout(input);
    expect(a.url).toMatch(/^http:\/\/app\.test\/cobranca\/simulado\?sessao=sim_/);
    expect((await sim.getCheckout(a.sessionId))?.status).toBe("open");
    expect(sim.pay(a.sessionId)).toBe(true);
    expect(sim.pay(a.sessionId)).toBe(false);
    expect(await sim.getCheckout(a.sessionId)).toMatchObject({
      status: "paid",
      cycleStart: new Date("2026-12-01T00:00:00Z"),
      cycleEnd: new Date("2026-12-31T00:00:00Z"),
    });
    const b = await sim.createCheckout(input);
    expect(sim.abandon(b.sessionId)).toBe(true);
    expect((await sim.getCheckout(b.sessionId))?.status).toBe("expired");
    expect(await sim.getCheckout("sim_nao")).toBeNull();
    expect(await sim.parseEvent("{}", "x")).toBeNull();
  });
});
