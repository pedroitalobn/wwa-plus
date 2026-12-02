/** Planos, conta de cobrança e créditos (spec 005, fase E2-001). */

export interface Plan {
  readonly key: string;
  readonly name: string;
  readonly priceUsdCents: number;
  readonly creditsPerCycle: number;
  readonly limits: { readonly organizations: number; readonly people: number; readonly agents: number };
}

export type PaymentProviderId = "stripe" | "simulated";

export interface BillingAccount {
  readonly organizationId: string;
  readonly planKey: string;
  readonly holderUserId: string;
  readonly status: "active" | "past_due" | "canceled";
  readonly provider: PaymentProviderId | null;
  readonly cycleStart: Date;
  readonly cycleEnd: Date;
}

export type LedgerKind = "grant" | "consume" | "refund" | "expire" | "adjust";

export interface LedgerEntry {
  readonly id: string;
  readonly kind: LedgerKind;
  readonly amount: number;
  readonly reason: string;
  readonly actorId: string | null;
  readonly createdAt: Date;
}

export interface BillingView {
  readonly account: BillingAccount;
  readonly plans: readonly Plan[];
  /** Saldo do ciclo atual (soma dos lançamentos do ciclo). */
  readonly balance: number;
  readonly ledger: readonly LedgerEntry[];
}

/** Assinatura confirmada pelo provedor: o que aplicar na conta. */
export interface AppliedSubscription {
  readonly planKey: string;
  readonly holderUserId: string;
  readonly provider: PaymentProviderId;
  readonly customerId: string | null;
  readonly subscriptionId: string | null;
  readonly cycleStart: Date;
  readonly cycleEnd: Date;
  /** Idempotência: o mesmo aviso nunca concede créditos duas vezes. */
  readonly reference: string;
}

/** Operações numa transação presa à organização. Toda leitura garante a conta e vira o ciclo vencido (Free renova sozinho). */
export interface BillingTx {
  view(ledgerLimit: number): Promise<BillingView>;
  /** Troca o plano e concede os créditos do novo ciclo; `false` se a referência já foi aplicada. */
  applySubscription(input: AppliedSubscription): Promise<boolean>;
  /** Volta ao Free (assinatura cancelada no provedor); `false` se a referência já foi aplicada. */
  cancelSubscription(input: { reference: string }): Promise<boolean>;
  appendAudit(entry: {
    action: string;
    targetType: string;
    targetId: string;
    data?: Readonly<Record<string, unknown>>;
  }): Promise<void>;
}

export interface BillingStore {
  /** Roda `work` com o contexto da organização; `null` se a pessoa não é membro. */
  inBilling<A>(userId: string, organizationId: string, work: (tx: BillingTx) => Promise<A>): Promise<A | null>;
}

/** Porta do provedor de pagamento (Stripe, simulado; Asaas e Pagar.me depois). */
export interface PaymentProvider {
  readonly id: PaymentProviderId;
  createCheckout(input: {
    organizationId: string;
    holderUserId: string;
    holderEmail: string;
    plan: Plan;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ sessionId: string; url: string }>;
  /** Estado do checkout no provedor; `null` se não existe. */
  getCheckout(sessionId: string): Promise<CheckoutResult | null>;
  /** Aviso assinado do provedor; `null` se a assinatura não confere. */
  parseEvent(rawBody: string, signature: string | null): Promise<ProviderEvent | null>;
}

export interface SubscriptionRef {
  readonly organizationId: string;
  readonly planKey: string;
  readonly holderUserId: string;
}

export interface CheckoutResult {
  readonly status: "paid" | "open" | "expired";
  readonly metadata: SubscriptionRef | null;
  readonly customerId: string | null;
  readonly subscriptionId: string | null;
  readonly cycleStart: Date | null;
  readonly cycleEnd: Date | null;
}

export type ProviderEvent =
  | {
      readonly id: string;
      readonly type: "renewed";
      readonly metadata: SubscriptionRef;
      readonly customerId: string | null;
      readonly subscriptionId: string;
      readonly cycleStart: Date;
      readonly cycleEnd: Date;
    }
  | {
      readonly id: string;
      readonly type: "canceled";
      readonly metadata: SubscriptionRef;
      readonly subscriptionId: string;
    }
  | { readonly id: string; readonly type: "ignored" };

/** Tarifas de plataforma em créditos por unidade (versionadas com o produto; spec 005 FR-004). */
export const RATES = { "web.scrape": 1 } as const;
export type RatedResource = keyof typeof RATES;
