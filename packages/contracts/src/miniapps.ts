import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Mini apps (specs 122 e 123): o app escrito pelo agente, o manifesto aprovado por uma pessoa, a ponte do runtime e a publicação fora da
 * empresa com aprovação e checagem de dados sensíveis. Ler e usar exigem `agents.run`; aprovar e decidir, `agents.manage`. O visitante de
 * fora usa só `openPublic` e `callPublic`, pelo link.
 */
const at = z.iso.datetime({ offset: true });
export const miniApp = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  runId: z.uuid().nullable(),
  title: z.string(),
  currentVersion: z.number().int(),
  approvedCapabilities: z.array(z.string()).nullable(),
  createdAt: at,
  updatedAt: at,
});
export const miniAppVersion = z.object({
  version: z.number().int(),
  source: z.string(),
  capabilities: z.array(z.string()),
  note: z.string().nullable(),
  createdAt: at,
});
export const finding = z.object({
  kind: z.enum(["cpf", "email", "telefone", "cartao", "segredo", "valor"]),
  where: z.string(),
  excerpt: z.string(),
});
export const publication = z.object({
  id: z.uuid(),
  appId: z.uuid(),
  version: z.number().int(),
  token: z.string(),
  expiresAt: at,
  status: z.enum(["pending", "active", "rejected", "revoked"]),
  requestedBy: z.uuid(),
  decidedBy: z.uuid().nullable(),
  decidedAt: at.nullable(),
  findings: z.array(finding),
  createdAt: at,
});
export type MiniApp = z.infer<typeof miniApp>;
export type MiniAppVersion = z.infer<typeof miniAppVersion>;
export type Publication = z.infer<typeof publication>;
export type Finding = z.infer<typeof finding>;

const bridge = { capability: z.string().max(40), method: z.string().max(40), args: z.unknown().optional() };

export const miniAppsContract = {
  list: oc.output(z.array(miniApp)),
  get: oc.input(z.object({ id: z.string() })).output(
    z.object({
      app: miniApp,
      approved: z.boolean(),
      versions: z.array(miniAppVersion),
      publications: z.array(publication),
    }),
  ),
  approve: oc.input(z.object({ id: z.string() })).output(miniApp.nullable()),
  call: oc.input(z.object({ id: z.string(), ...bridge })).output(z.unknown()),
  publish: oc.input(z.object({ id: z.string(), days: z.number().int().min(1).max(90) })).output(publication),
  decide: oc
    .input(
      z.object({
        id: z.string(),
        decision: z.enum(["approve", "reject", "revoke"]),
        confirmFindings: z.boolean().default(false),
      }),
    )
    .output(publication),
  openPublic: oc
    .input(z.object({ token: z.string().max(80) }))
    .output(z.object({ title: z.string(), source: z.string(), capabilities: z.array(z.string()), expiresAt: at })),
  callPublic: oc.input(z.object({ token: z.string().max(80), ...bridge })).output(z.unknown()),
};
