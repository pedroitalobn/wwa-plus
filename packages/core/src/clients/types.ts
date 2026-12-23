import type { EnvironmentName } from "../tenancy/types.ts";

/** Clientes MCP que operam o WWA+ (spec 116). */
export const CLIENT_ACCESS = ["read", "operate", "manage"] as const;
export type ClientAccess = (typeof CLIENT_ACCESS)[number];
export const TOOLSETS = [
  "guide",
  "agents",
  "tasks",
  "inbox",
  "emergency",
  "knowledge",
  "connections",
  "usage",
] as const;
export type Toolset = (typeof TOOLSETS)[number];
export const DEFAULT_TOOLSETS: readonly Toolset[] = ["guide", "agents", "tasks", "inbox", "emergency"];

/** O que cada nível alcança; a permissão da pessoa ainda limita a cada chamada. */
export const ACCESS_PERMISSIONS: Readonly<Record<ClientAccess, readonly string[]>> = {
  read: ["agents.run"],
  operate: ["agents.run"],
  manage: ["agents.run", "agents.manage"],
};

export interface OAuthClient {
  readonly id: string;
  readonly name: string;
  readonly redirectUris: readonly string[];
}

/** Pedido de acesso em andamento, antes de uma pessoa decidir. */
export interface ClientGrant {
  readonly id: string;
  readonly kind: "oauth" | "pairing";
  readonly clientId: string | null;
  readonly clientName: string;
  readonly redirectUri: string | null;
  readonly state: string | null;
  readonly status: "pending" | "approved" | "denied" | "used";
  readonly expiresAt: Date;
}
export type NewClientGrant =
  | {
      readonly kind: "oauth";
      readonly clientId: string;
      readonly clientName: string;
      readonly redirectUri: string;
      readonly codeChallenge: string;
      readonly state: string | null;
      readonly expiresAt: Date;
    }
  | {
      readonly kind: "pairing";
      readonly clientName: string;
      readonly userCodeHash: string;
      readonly deviceCodeHash: string;
      readonly expiresAt: Date;
    };

export interface ClientSettings {
  readonly name: string;
  readonly access: ClientAccess;
  readonly toolsets: readonly Toolset[];
  /** Roda sem perguntar o que desfaz com limpeza; sem isso, vira pedido. O que não tem volta sempre pergunta. */
  readonly allowCleanup: boolean;
  readonly locale: string;
}
export interface ClientConnection extends ClientSettings {
  readonly id: string;
  readonly kind: "oauth" | "pairing";
  readonly environment: EnvironmentName;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly connectedAt: Date | null;
  readonly lastUsedAt: Date | null;
  readonly revokedAt: Date | null;
}
/** Dono e lugar de um token de acesso válido. */
export interface ResolvedClient extends ClientSettings {
  readonly id: string;
  readonly userId: string;
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly environment: EnvironmentName;
}

/** Par de tokens já em hash, com o prazo de cada um. */
export interface TokenPair {
  readonly accessHash: string;
  readonly accessUntil: Date;
  readonly refreshHash: string;
  readonly refreshUntil: Date;
}

/** O que acontece antes de haver pessoa ou tenant: registro, pedido de acesso e tokens. */
export interface ClientStore {
  register(input: OAuthClient): Promise<void>;
  client(id: string): Promise<OAuthClient | null>;
  /** Guarda o pedido e apaga os vencidos há mais de um dia. */
  createGrant(input: NewClientGrant): Promise<string>;
  /** Pelo id (navegador) ou pelo hash do código que a pessoa digita. */
  grant(by: { id: string } | { userCodeHash: string }): Promise<ClientGrant | null>;
  denyGrant(id: string): Promise<boolean>;
  redeemCode(
    input: { codeHash: string; clientId: string; redirectUri: string; codeChallenge: string },
    tokens: TokenPair,
  ): Promise<boolean>;
  redeemDevice(
    deviceCodeHash: string,
    tokens: TokenPair,
  ): Promise<"ok" | "pending" | "slow_down" | "denied" | "expired" | "invalid">;
  refresh(input: { refreshHash: string; clientId: string | null }, tokens: TokenPair): Promise<boolean>;
  /** Token de acesso válido de conexão ativa, cuja pessoa ainda é membro; marca o último uso. */
  resolve(accessHash: string): Promise<ResolvedClient | null>;
  revokeToken(hash: string): Promise<void>;
}

export type ClientRequestStatus = "pending" | "approved" | "refused" | "done" | "failed";
/** Ação que um cliente pediu e só roda se uma pessoa aprovar. `approved` sem fim é queda no meio: não roda de novo. */
export interface ClientRequest {
  readonly id: string;
  readonly connectionId: string | null;
  readonly apiKeyId: string | null;
  readonly tool: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly details: Readonly<Record<string, string>>;
  readonly status: ClientRequestStatus;
  readonly requestedBy: string;
  readonly decidedBy: string | null;
  readonly decidedAt: Date | null;
  readonly outcome: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}
export interface NewClientRequest {
  readonly connectionId: string | null;
  readonly apiKeyId: string | null;
  readonly tool: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly details: Readonly<Record<string, string>>;
}

/** Operações dentro do tenant (fazem parte de `TenantTx`). */
export interface ClientTx {
  /** Cria a conexão e liga ao pedido ainda pendente; `null` se ele já foi decidido ou venceu. */
  approveGrant(grantId: string, settings: ClientSettings, codeHash: string | null): Promise<ClientConnection | null>;
  listClientConnections(): Promise<ClientConnection[]>;
  revokeClientConnection(id: string): Promise<boolean>;
  insertClientRequest(input: NewClientRequest): Promise<ClientRequest>;
  /** Mais novos primeiro. */
  listClientRequests(limit: number): Promise<ClientRequest[]>;
  getClientRequest(id: string): Promise<ClientRequest | null>;
  /** Só muda o que está pendente e no prazo; `null` se outra pessoa já decidiu. */
  decideClientRequest(id: string, decision: "approved" | "refused"): Promise<ClientRequest | null>;
  finishClientRequest(id: string, ok: boolean, outcome: string): Promise<void>;
  /** Para um agente ou todos: marca e pede o cancelamento do que está em andamento. */
  pauseAgents(agentId: string | null): Promise<{ agentIds: string[]; runIds: string[] }>;
  resumeAgents(agentId: string | null): Promise<string[]>;
}

/** Uma ferramenta como o cliente MCP a vê. */
export interface McpServerTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly readOnly: boolean;
  readonly destructive: boolean;
}
export interface McpServerSession {
  readonly instructions: string;
  readonly tools: readonly McpServerTool[];
  /** Textos na ordem; `failed` para o cliente saber que não deu certo. */
  call(name: string, args: Readonly<Record<string, unknown>>): Promise<{ texts: readonly string[]; failed: boolean }>;
}
/** Porta do protocolo: atende um pedido HTTP com a sessão de quem já foi identificado. */
export type McpServerProtocol = (request: Request, session: McpServerSession) => Promise<Response>;
