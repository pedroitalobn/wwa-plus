/** Gateway MCP (spec 127, fase E4-005): porta do cliente MCP remoto e registros de conexões e tools. */
import type { UndoPrice } from "../harness/types.ts";

/** Definição de uma tool como o servidor anuncia (o que fica fixado). */
export interface McpToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: unknown;
  readonly annotations: Readonly<Record<string, unknown>>;
}

/** Estado do OAuth entre o começo e o retorno, lacrado no banco. */
export interface PendingAuthorization {
  readonly state: string;
  readonly codeVerifier: string;
  readonly clientInformation: unknown;
}

export interface McpTokens {
  readonly accessToken: string;
  readonly refreshToken: string | null;
  /** Registro do cliente no servidor de autorização: sem ele não dá para renovar. */
  readonly clientInformation?: unknown;
}

export type ListToolsResult =
  | { readonly kind: "ok"; readonly tools: readonly McpToolDefinition[] }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "error"; readonly message: string };

export type CallToolResult =
  | { readonly kind: "ok"; readonly text: string }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "error"; readonly message: string };

/** Porta do cliente MCP remoto (adaptador com o SDK oficial). */
export interface McpGateway {
  listTools(url: string, accessToken: string | null): Promise<ListToolsResult>;
  /** Descobre o servidor de autorização (RFC 9728), registra o cliente e devolve a URL para a pessoa aprovar (PKCE). */
  startAuthorization(input: {
    url: string;
    redirectUri: string;
    state: string;
  }): Promise<{ authorizationUrl: string; pending: PendingAuthorization }>;
  finishAuthorization(input: {
    url: string;
    redirectUri: string;
    code: string;
    pending: PendingAuthorization;
  }): Promise<McpTokens>;
  /** Chama uma tool; o resultado volta como texto para o modelo. */
  callTool(input: {
    url: string;
    accessToken: string | null;
    name: string;
    arguments: Readonly<Record<string, unknown>>;
    signal: AbortSignal;
  }): Promise<CallToolResult>;
  /** Renova o token vencido; `null` quando a pessoa precisa entrar de novo. */
  refreshTokens(url: string, tokens: McpTokens): Promise<McpTokens | null>;
}

export type McpConnectionStatus = "connecting" | "needs_auth" | "active" | "error" | "revoked";

export interface McpConnectionRecord {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly status: McpConnectionStatus;
  readonly authSealed: string | null;
  readonly pendingSealed: string | null;
  readonly lastError: string | null;
  readonly checkedAt: Date | null;
  readonly createdAt: Date;
  /** Do workspace ou pessoal (a conta de uma pessoa); a pessoal cai quando ela sai da organização (spec 129). */
  readonly scope: "workspace" | "personal";
  readonly createdBy: string;
  /** Saúde: falhas seguidas e a última verificação boa. */
  readonly consecutiveFailures: number;
  readonly lastOkAt: Date | null;
}

export interface McpToolRecord {
  readonly id: string;
  readonly connectionId: string;
  readonly name: string;
  readonly definition: McpToolDefinition;
  readonly definitionHash: string;
  readonly undo: UndoPrice;
  readonly status: "active" | "quarantined" | "missing";
  readonly pendingDefinition: McpToolDefinition | null;
  readonly pendingHash: string | null;
  readonly updatedAt: Date;
}
