import { randomUUID } from "node:crypto";
import type { CheckoutResult, PaymentProvider, SubscriptionRef } from "@wwa/core";

/**
 * Provedor de pagamento simulado (spec 005): só fora de produção, para desenvolver e testar sem conta no provedor. O "pagamento" é uma
 * página do próprio app que chama `pay` ou `abandon`; cada pagamento abre um ciclo de 30 dias. Guarda tudo em memória do processo.
 */
export interface SimulatedPayments extends PaymentProvider {
  pay(sessionId: string): boolean;
  abandon(sessionId: string): boolean;
}

export function createSimulatedPayments(options: { publicUrl: string; now?: () => Date }): SimulatedPayments {
  const now = options.now ?? (() => new Date());
  const sessions = new Map<string, { meta: SubscriptionRef; result: CheckoutResult }>();
  return {
    id: "simulated",
    async createCheckout(input) {
      const sessionId = `sim_${randomUUID()}`;
      const meta = { organizationId: input.organizationId, planKey: input.plan.key, holderUserId: input.holderUserId };
      sessions.set(sessionId, {
        meta,
        result: {
          status: "open",
          metadata: meta,
          customerId: null,
          subscriptionId: null,
          cycleStart: null,
          cycleEnd: null,
        },
      });
      const params = new URLSearchParams({
        sessao: sessionId,
        plano: input.plan.name,
        volta: input.successUrl,
        cancela: input.cancelUrl,
      });
      return { sessionId, url: `${options.publicUrl}/cobranca/simulado?${params}` };
    },
    async getCheckout(sessionId) {
      return sessions.get(sessionId)?.result ?? null;
    },
    async parseEvent() {
      return null; // o simulado não envia avisos
    },
    pay(sessionId) {
      const session = sessions.get(sessionId);
      if (session === undefined || session.result.status !== "open") return false;
      const start = new Date(Math.floor(now().getTime() / 1000) * 1000);
      session.result = {
        status: "paid",
        metadata: session.meta,
        customerId: `sim_cus_${session.meta.organizationId}`,
        subscriptionId: `sim_sub_${sessionId.slice(4)}`,
        cycleStart: start,
        cycleEnd: new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000),
      };
      return true;
    },
    abandon(sessionId) {
      const session = sessions.get(sessionId);
      if (session === undefined || session.result.status !== "open") return false;
      session.result = { ...session.result, status: "expired" };
      return true;
    },
  };
}
