/** Webhooks de saída assinados (spec 007). */

/** Eventos que um endpoint pode assinar nesta fase. */
export const WEBHOOK_EVENTS = ["note.created", "note.updated", "note.deleted"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export interface WebhookEndpointRecord {
  readonly id: string;
  readonly url: string;
  readonly events: readonly string[];
  readonly active: boolean;
  readonly createdAt: Date;
}

export interface WebhookDeliveryRecord {
  readonly id: string;
  readonly endpointId: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly status: "pending" | "sending" | "delivered" | "failed";
  readonly attempts: number;
  readonly lastStatusCode: number | null;
  readonly lastError: string | null;
  readonly createdAt: Date;
  readonly deliveredAt: Date | null;
}

/** Uma entrega pronta para enviar, pega pelo despachante (todos os tenants). */
export interface ClaimedDelivery {
  readonly id: string;
  readonly url: string;
  readonly secretSealed: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly payload: unknown;
  readonly attempts: number;
}

/** Fila de entregas vista pelo despachante (porta; no Postgres, funções do papel wwa_owner). */
export interface WebhookQueue {
  claim(batch: number): Promise<ClaimedDelivery[]>;
  result(id: string, outcome: { ok: boolean; statusCode: number | null; error: string | null }): Promise<void>;
}

/** Envia o POST; recusa destino interno (a menos que o ambiente permita) e não segue redirecionamento. */
export interface WebhookSender {
  send(input: { url: string; body: string; headers: Readonly<Record<string, string>> }): Promise<{ status: number }>;
}
