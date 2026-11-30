import type { Plan } from "./types.ts";

/** Catálogo inicial (docs/99 #13), igual ao semeado em `0006_billing.sql`; o store em memória usa este. */
export const DEFAULT_PLANS: readonly Plan[] = [
  {
    key: "free",
    name: "Free",
    priceUsdCents: 0,
    creditsPerCycle: 100,
    limits: { organizations: 1, people: 3, agents: 2 },
  },
  {
    key: "pro",
    name: "Pro",
    priceUsdCents: 2900,
    creditsPerCycle: 2000,
    limits: { organizations: 3, people: 10, agents: 10 },
  },
  {
    key: "business",
    name: "Business",
    priceUsdCents: 9900,
    creditsPerCycle: 10000,
    limits: { organizations: 10, people: 50, agents: 50 },
  },
];

/** Um ciclo de cobrança do Free (os pagos seguem o período do provedor). */
export const FREE_CYCLE_MS = 30 * 24 * 60 * 60 * 1000;
