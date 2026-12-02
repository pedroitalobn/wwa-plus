import { oc } from "@orpc/contract";
import { z } from "zod";
import { tenantEnvironment } from "./tenancy.ts";

/** Chaves de API do workspace e ambiente selecionados (spec 007). Exige `api_keys.manage`. */
export const apiKey = z.object({
  id: z.uuid(),
  name: z.string(),
  prefix: z.string(),
  scopes: z.array(z.string()),
  environment: tenantEnvironment,
  createdBy: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  lastUsedAt: z.iso.datetime({ offset: true }).nullable(),
  revokedAt: z.iso.datetime({ offset: true }).nullable(),
});

export type ApiKey = z.infer<typeof apiKey>;

export const apiKeysContract = {
  list: oc.output(z.array(apiKey)),
  /** O segredo volta só nesta resposta; depois só o prefixo. */
  create: oc
    .input(z.object({ name: z.string().trim().min(1).max(80), scopes: z.array(z.string()).min(1).max(64) }))
    .output(z.object({ key: apiKey, secret: z.string() })),
  revoke: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
};

/** Webhooks de saída do workspace e ambiente selecionados (spec 007). Exige `api_keys.manage`. */
export const webhookEndpoint = z.object({
  id: z.uuid(),
  url: z.string(),
  events: z.array(z.string()),
  active: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
});
export const webhookDelivery = z.object({
  id: z.uuid(),
  endpointId: z.uuid(),
  eventId: z.uuid(),
  eventType: z.string(),
  status: z.enum(["pending", "sending", "delivered", "failed"]),
  attempts: z.number().int(),
  lastStatusCode: z.number().int().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  deliveredAt: z.iso.datetime({ offset: true }).nullable(),
});

export type WebhookEndpoint = z.infer<typeof webhookEndpoint>;
export type WebhookDelivery = z.infer<typeof webhookDelivery>;

export const webhooksContract = {
  list: oc.output(z.object({ endpoints: z.array(webhookEndpoint), deliveries: z.array(webhookDelivery) })),
  /** O segredo de assinatura volta só nesta resposta. */
  create: oc
    .input(z.object({ url: z.string().min(8).max(2048), events: z.array(z.string()).min(1).max(32) }))
    .output(z.object({ endpoint: webhookEndpoint, secret: z.string() })),
  remove: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
  redeliver: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
};
