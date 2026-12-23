import {
  checkOwnToolInput,
  checkProcedureInput,
  contract,
  inputJsonSchema,
  type OwnTool,
  ownToolJsonSchema,
  type ToolInputCheck,
} from "@wwa/contracts";
import type { Permission, Toolset } from "@wwa/core";
import type { MessageKey } from "@wwa/i18n";
import { type PermissionRoute, ROUTE_ACCESS } from "./access.ts";

/**
 * Preço de desfazer (doc 28): `read` só consulta; `one_click` desfaz com um clique; `cleanup` dá trabalho para desfazer e pergunta, a menos
 * que a pessoa tenha liberado na conexão; `none` não tem volta e sempre pergunta.
 */
export type ToolEffect = "read" | "one_click" | "cleanup" | "none";
type RouteTool = readonly [set: Toolset, effect: ToolEffect, route: PermissionRoute, untrusted?: "untrusted"];
type Own = readonly [set: Toolset, effect: ToolEffect, permission: Permission | null, untrusted?: "untrusted"];

/** Ferramentas que chamam o procedimento da tela: entrada, permissão e resposta são as dele. Conteúdo de terceiros leva `untrusted`. */
const ROUTES = {
  agents_list: ["agents", "read", "agents.list"],
  agents_draft: ["agents", "read", "agents.draft"],
  agents_try: ["agents", "read", "agents.try", "untrusted"],
  agents_create: ["agents", "cleanup", "agents.create"],
  agents_set_model: ["agents", "one_click", "agents.setModel"],
  agents_set_review: ["agents", "one_click", "agents.setReview"],
  agents_set_profile: ["agents", "one_click", "agents.setProfile"],
  agents_set_apps: ["agents", "cleanup", "agents.setConnections"],
  company_rules: ["agents", "read", "conduct.rules"],
  models_recommend: ["agents", "read", "models.recommend"],
  gallery_list: ["agents", "read", "gallery.list"],
  gallery_install: ["agents", "cleanup", "gallery.install"],
  runs_list: ["tasks", "read", "runs.list", "untrusted"],
  runs_parts: ["tasks", "read", "runs.parts", "untrusted"],
  workflows_list: ["tasks", "read", "workflows.list", "untrusted"],
  workflows_get: ["tasks", "read", "workflows.get", "untrusted"],
  workflows_start: ["tasks", "one_click", "workflows.start"],
  files_get: ["tasks", "read", "files.get", "untrusted"],
  attention_list: ["inbox", "read", "attention.list", "untrusted"],
  approvals_list: ["inbox", "read", "approvals.list", "untrusted"],
  inbox_list: ["inbox", "read", "inbox.list", "untrusted"],
  conversations_get: ["inbox", "read", "conversations.get", "untrusted"],
  emergency_status: ["emergency", "read", "emergency.status"],
  emergency_stop: ["emergency", "one_click", "emergency.stop"],
  emergency_resume: ["emergency", "one_click", "emergency.resume"],
  memory_list: ["knowledge", "read", "memory.list", "untrusted"],
  memory_add: ["knowledge", "one_click", "memory.add"],
  memory_remove: ["knowledge", "cleanup", "memory.remove"],
  memory_forget: ["knowledge", "none", "memory.forget"],
  brain_overview: ["knowledge", "read", "brain.get", "untrusted"],
  brain_ask: ["knowledge", "read", "brain.ask", "untrusted"],
  brain_page: ["knowledge", "read", "brain.page", "untrusted"],
  brain_add_text: ["knowledge", "one_click", "brain.addText"],
  brain_remove: ["knowledge", "none", "brain.remove"],
  brain_signals: ["knowledge", "read", "brain.signals", "untrusted"],
  brain_flag: ["knowledge", "one_click", "brain.flag"],
  apps_list: ["connections", "read", "mcp.list", "untrusted"],
  usage_panel: ["usage", "read", "insights.panel"],
} as const satisfies Record<string, RouteTool>;

const OWN = {
  wwa_guide: ["guide", "read", null],
  connection_info: ["guide", "read", null],
  search_tools: ["guide", "read", null],
  tasks_run: ["tasks", "one_click", "agents.run", "untrusted"],
  tasks_continue: ["tasks", "one_click", "agents.run", "untrusted"],
  tasks_get: ["tasks", "read", "agents.run", "untrusted"],
  tasks_cancel: ["tasks", "one_click", "agents.run", "untrusted"],
  request_status: ["inbox", "read", "agents.run"],
} as const satisfies Record<OwnTool, Own>;

export interface CatalogTool {
  readonly name: string;
  readonly set: Toolset;
  readonly effect: ToolEffect;
  /** `null`: basta a conexão valer. */
  readonly permission: Permission | null;
  readonly untrusted: boolean;
  /** Caminho do procedimento, ou `null` para as ferramentas próprias. */
  readonly route: PermissionRoute | null;
  readonly description: MessageKey;
  readonly inputSchema: Record<string, unknown>;
  check(input: unknown): ToolInputCheck;
}

type Procedure = Parameters<typeof inputJsonSchema>[0];
const procedureAt = (path: string): Procedure => {
  const [area, name] = path.split(".") as [string, string];
  return (contract as unknown as Record<string, Record<string, Procedure>>)[area]?.[name] as Procedure;
};

export const CATALOG: readonly CatalogTool[] = [
  ...Object.entries(OWN as Record<OwnTool, Own>).map(([name, [set, effect, permission, untrusted]]) => ({
    name,
    set,
    effect,
    permission,
    untrusted: untrusted !== undefined,
    route: null,
    description: `mcpTool.${name}` as MessageKey,
    inputSchema: ownToolJsonSchema(name as OwnTool),
    check: (input: unknown) => checkOwnToolInput(name as OwnTool, input),
  })),
  ...Object.entries(ROUTES as Record<string, RouteTool>).map(([name, [set, effect, route, untrusted]]) => ({
    name,
    set,
    effect,
    permission: ROUTE_ACCESS[route] as Permission,
    untrusted: untrusted !== undefined,
    route,
    description: `mcpTool.${name}` as MessageKey,
    inputSchema: inputJsonSchema(procedureAt(route)),
    check: (input: unknown) => checkProcedureInput(procedureAt(route), input),
  })),
];
export const toolNamed = (name: string) => CATALOG.find((t) => t.name === name) ?? null;
export const isOwnTool = (name: string): name is OwnTool => Object.hasOwn(OWN, name);

/** O que nunca passa pelo MCP (doc 29): decidir aprovações, credenciais, pagamento, acesso e as próprias conexões. */
export const NEVER_BY_MCP =
  /^(approvals\.decide|clients\.|apiKeys\.|webhooks\.|proxies\.|billing\.|roles\.|functions\.|assignments\.|members\.|memberships\.|teams\.|departments\.|directory\.|authz\.|auth\.|organizations\.|onboarding\.|models\.(connect|disconnect)|mcp\.(connect|connectPersonal|finishAuthorization|acceptTool)|miniApps\.|dev\.)/;
