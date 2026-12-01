import type { Contract } from "@wwa/contracts";
import type { Permission } from "@wwa/core";

/** Todo procedimento do contrato, como `área.procedimento`. */
export type RoutePath = {
  [K in keyof Contract & string]: `${K}.${keyof Contract[K] & string}`;
}[keyof Contract & string];

/**
 * O que cada procedimento exige (spec 004, FR-005 e SC-001): uma permissão do catálogo, `identity` (só estar identificado), `public` ou
 * `dev` (só fora de produção). O `satisfies` obriga toda rota nova a declarar a sua; o teste do roteador confere o comportamento.
 */
export const ROUTE_ACCESS = {
  "system.status": "public",
  "system.echo": "public",
  "auth.providers": "public",
  "tenancy.context": "identity",
  "organizations.setRequireTwoFactor": "organization.security",
  "notes.list": "notes.read",
  "notes.create": "notes.write",
  "notes.update": "notes.write",
  "notes.remove": "notes.write",
  "audit.list": "audit.read",
  "dev.identities": "dev",
  "dev.addMember": "dev",
  "dev.emails": "dev",
  "web.scrape": "web.scrape",
  // Listar perfis serve para escolher um ao raspar (sem credenciais); criar, remover e testar é gestão.
  "proxies.list": "web.scrape",
  "proxies.create": "proxies.manage",
  "proxies.remove": "proxies.manage",
  "proxies.test": "proxies.manage",
  "authz.me": "identity",
  "authz.catalog": "identity",
  "roles.list": "access.manage",
  "roles.create": "access.manage",
  "roles.remove": "access.manage",
  "functions.list": "access.manage",
  "functions.create": "access.manage",
  "functions.remove": "access.manage",
  "assignments.list": "access.manage",
  "assignments.create": "access.manage",
  "assignments.remove": "access.manage",
  "members.list": "members.read",
  "members.offboard": "access.manage",
  "organizations.setVisibilityRule": "access.manage",
  "directory.get": "members.read",
  "departments.create": "teams.manage",
  "departments.update": "teams.manage",
  "departments.remove": "teams.manage",
  "teams.create": "teams.manage",
  "teams.remove": "teams.manage",
  "memberships.add": "teams.manage",
  "memberships.remove": "teams.manage",
  "billing.get": "billing.manage",
  "billing.checkout": "billing.manage",
  "billing.confirm": "billing.manage",
  "dev.payCheckout": "dev",
  "apiKeys.list": "api_keys.manage",
  "apiKeys.create": "api_keys.manage",
  "apiKeys.revoke": "api_keys.manage",
  "webhooks.list": "api_keys.manage",
  "webhooks.create": "api_keys.manage",
  "webhooks.remove": "api_keys.manage",
  "webhooks.redeliver": "api_keys.manage",
  "agents.list": "agents.run",
  "agents.create": "agents.manage",
  "runs.list": "agents.run",
  "runs.start": "agents.run",
  "runs.get": "agents.run",
  "runs.cancel": "agents.run",
  "approvals.list": "agents.run",
  "approvals.decide": "agents.manage",
  "conversations.list": "agents.run",
  "conversations.create": "agents.run",
  "conversations.get": "agents.run",
  "conversations.send": "agents.run",
  "conversations.editMessage": "agents.run",
  "conversations.moveMessage": "agents.run",
  "conversations.removeMessage": "agents.run",
  "conversations.sendNow": "agents.run",
  "inbox.list": "agents.run",
  "inbox.take": "agents.run",
  "inbox.reply": "agents.run",
  "inbox.release": "agents.run",
  "mcp.list": "agents.run",
  "gallery.list": "agents.run",
  "gallery.item": "agents.run",
  "gallery.install": "agents.manage",
  "gallery.installations": "agents.run",
  "mcp.connectPersonal": "agents.run",
  "mcp.checkAll": "agents.manage",
  "mcp.connect": "agents.manage",
  "mcp.finishAuthorization": "agents.manage",
  "mcp.refresh": "agents.manage",
  "mcp.acceptTool": "agents.manage",
} as const satisfies Record<RoutePath, Permission | "public" | "identity" | "dev">;

/** Rotas que exigem uma permissão do catálogo. */
export type PermissionRoute = {
  [P in RoutePath]: (typeof ROUTE_ACCESS)[P] extends Permission ? P : never;
}[RoutePath];
