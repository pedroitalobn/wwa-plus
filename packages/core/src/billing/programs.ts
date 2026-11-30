import { Effect } from "effect";
import { authorize } from "../authz/programs.ts";
import type { AccessStore } from "../authz/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { Identity } from "../tenancy/types.ts";
import type { BillingStore, BillingTx, PaymentProvider, SubscriptionRef } from "./types.ts";

type Store = AccessStore & BillingStore;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = (cause: unknown) => new Unavailable({ cause });

const inBilling = <A>(store: Store, userId: string, organizationId: string, work: (tx: BillingTx) => Promise<A>) =>
  Effect.gen(function* () {
    const result = yield* Effect.tryPromise({
      try: () => store.inBilling(userId, organizationId, work),
      catch: unavailable,
    });
    if (result === null) return yield* Effect.fail(new NotFound());
    return result;
  });

const managed = <A, E>(store: Store, identity: Identity, organizationId: string, run: () => Effect.Effect<A, E>) =>
  Effect.flatMap(authorize(store, identity, "billing.manage", { organizationId }), run);

/** Referência de concessão por assinatura e ciclo: o retorno do checkout e o aviso da primeira fatura não concedem duas vezes. */
const cycleReference = (subscriptionId: string, cycleStart: Date) =>
  `sub:${subscriptionId}:${cycleStart.toISOString()}`;

/** Plano, saldo do ciclo e últimos lançamentos (`billing.manage`). */
export const getBilling = (store: Store, identity: Identity, organizationId: string) =>
  managed(store, identity, organizationId, () =>
    inBilling(store, identity.userId, organizationId, (tx) => tx.view(50)),
  );

/** Começa a assinatura de um plano pago: o provedor devolve o endereço do pagamento. */
export const startCheckout = (
  store: Store,
  provider: PaymentProvider,
  identity: Identity,
  organizationId: string,
  input: { planKey: string; holderEmail: string; successUrl: string; cancelUrl: string },
) =>
  managed(store, identity, organizationId, () =>
    Effect.gen(function* () {
      const view = yield* inBilling(store, identity.userId, organizationId, (tx) => tx.view(0));
      const plan = view.plans.find((p) => p.key === input.planKey);
      if (plan === undefined || plan.priceUsdCents === 0)
        return yield* Effect.fail(new InvalidInput({ field: "planKey" }));
      const session = yield* Effect.tryPromise({
        try: () =>
          provider.createCheckout({
            organizationId,
            holderUserId: identity.userId,
            holderEmail: input.holderEmail,
            plan,
            successUrl: input.successUrl,
            cancelUrl: input.cancelUrl,
          }),
        catch: unavailable,
      });
      yield* inBilling(store, identity.userId, organizationId, (tx) =>
        tx.appendAudit({
          action: "billing.checkout_started",
          targetType: "organization",
          targetId: organizationId,
          data: { planKey: plan.key, provider: provider.id },
        }),
      );
      return session;
    }),
  );

/** Retorno do checkout: consulta o provedor e, se pago, aplica o plano (idempotente). */
export const confirmCheckout = (
  store: Store,
  provider: PaymentProvider,
  identity: Identity,
  organizationId: string,
  sessionId: string,
) =>
  managed(store, identity, organizationId, () =>
    Effect.gen(function* () {
      if (sessionId.length === 0 || sessionId.length > 255) return yield* Effect.fail(new NotFound());
      const checkout = yield* Effect.tryPromise({ try: () => provider.getCheckout(sessionId), catch: unavailable });
      if (checkout === null || checkout.metadata?.organizationId !== organizationId) {
        return yield* Effect.fail(new NotFound());
      }
      if (
        checkout.status !== "paid" ||
        checkout.subscriptionId === null ||
        checkout.cycleStart === null ||
        checkout.cycleEnd === null
      ) {
        return { status: checkout.status, applied: false };
      }
      const meta = checkout.metadata;
      const { subscriptionId, cycleStart, cycleEnd } = checkout;
      const applied = yield* inBilling(store, identity.userId, organizationId, async (tx) => {
        const done = await tx.applySubscription({
          planKey: meta.planKey,
          holderUserId: meta.holderUserId,
          provider: provider.id,
          customerId: checkout.customerId,
          subscriptionId,
          cycleStart,
          cycleEnd,
          reference: cycleReference(subscriptionId, cycleStart),
        });
        if (done) {
          await tx.appendAudit({
            action: "billing.plan_changed",
            targetType: "organization",
            targetId: organizationId,
            data: { planKey: meta.planKey, provider: provider.id, holderUserId: meta.holderUserId },
          });
        }
        return done;
      });
      return { status: checkout.status, applied };
    }),
  );

/**
 * Aviso do provedor (webhook): renovação concede o novo ciclo; cancelamento volta ao Free. Roda com a titular da assinatura (que é
 * membro), porque o RLS exige uma pessoa no contexto. `invalid` se a assinatura do aviso não confere.
 */
export const handleProviderEvent = (
  store: Store,
  provider: PaymentProvider,
  rawBody: string,
  signature: string | null,
) =>
  Effect.gen(function* () {
    const event = yield* Effect.tryPromise({ try: () => provider.parseEvent(rawBody, signature), catch: unavailable });
    if (event === null) return "invalid" as const;
    if (event.type === "ignored") return "ignored" as const;
    const meta: SubscriptionRef = event.metadata;
    if (!UUID.test(meta.organizationId) || !UUID.test(meta.holderUserId)) return "ignored" as const;
    yield* inBilling(store, meta.holderUserId, meta.organizationId, async (tx) => {
      const done =
        event.type === "renewed"
          ? await tx.applySubscription({
              planKey: meta.planKey,
              holderUserId: meta.holderUserId,
              provider: provider.id,
              customerId: event.customerId,
              subscriptionId: event.subscriptionId,
              cycleStart: event.cycleStart,
              cycleEnd: event.cycleEnd,
              reference: cycleReference(event.subscriptionId, event.cycleStart),
            })
          : await tx.cancelSubscription({ reference: `canceled:${event.subscriptionId}` });
      if (done) {
        await tx.appendAudit({
          action: event.type === "renewed" ? "billing.cycle_renewed" : "billing.subscription_canceled",
          targetType: "organization",
          targetId: meta.organizationId,
          data: { provider: provider.id, eventId: event.id },
        });
      }
    });
    return "applied" as const;
  });
