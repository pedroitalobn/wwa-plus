import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Planos, cobrança e créditos (spec 005). Tudo exige `billing.manage` na organização. Recurso de plataforma sem saldo responde
 * `CREDITS_EXHAUSTED` (402).
 */
const id = z.uuid();
const isoDate = z.iso.datetime({ offset: true });
const orgInput = z.object({ organizationId: z.string() });

export const plan = z.object({
  key: z.string(),
  name: z.string(),
  priceUsdCents: z.number().int().nonnegative(),
  creditsPerCycle: z.number().int().nonnegative(),
  limits: z.object({ organizations: z.number().int(), people: z.number().int(), agents: z.number().int() }),
});

export const ledgerEntry = z.object({
  id,
  kind: z.enum(["grant", "consume", "refund", "expire", "adjust"]),
  amount: z.number().int(),
  reason: z.string(),
  actorId: id.nullable(),
  createdAt: isoDate,
});

export const billingView = z.object({
  account: z.object({
    planKey: z.string(),
    holderUserId: id,
    status: z.enum(["active", "past_due", "canceled"]),
    provider: z.enum(["stripe", "simulated"]).nullable(),
    cycleStart: isoDate,
    cycleEnd: isoDate,
  }),
  plans: z.array(plan),
  balance: z.number().int(),
  ledger: z.array(ledgerEntry),
});

export type Plan = z.infer<typeof plan>;
export type LedgerEntry = z.infer<typeof ledgerEntry>;
export type BillingView = z.infer<typeof billingView>;

export const billingContract = {
  get: oc.input(orgInput).output(billingView),
  /** Começa a assinatura de um plano pago; devolve o endereço do pagamento no provedor. */
  checkout: oc.input(orgInput.extend({ planKey: z.string().min(1).max(32) })).output(z.object({ url: z.string() })),
  /** Retorno do pagamento: consulta o provedor e aplica o plano se pago (idempotente). */
  confirm: oc
    .input(orgInput.extend({ sessionId: z.string().min(1).max(255) }))
    .output(z.object({ status: z.enum(["paid", "open", "expired"]), applied: z.boolean() })),
};

/** Só fora de produção: concluir ou abandonar um checkout do provedor simulado. */
export const devPaymentsContract = oc
  .input(z.object({ sessionId: z.string().min(1).max(255), outcome: z.enum(["pay", "abandon"]) }))
  .output(z.object({ ok: z.boolean() }));
