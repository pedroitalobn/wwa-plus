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
