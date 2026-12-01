import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { type AdminContract, type Contract, type TenantEnvironment, tenantHeaders } from "@wwa/contracts";

export type WwaClient = ContractRouterClient<Contract>;

/** Onde a superfície está operando agora. Lido a cada pedido, então pode mudar sem recriar o cliente. */
export interface WwaSelection {
  /** Identidade de desenvolvimento (só fora de produção, até a spec 003). */
  readonly devUserId?: string | undefined;
  readonly workspaceId?: string | undefined;
  readonly environment?: TenantEnvironment | undefined;
  /** Cookie de sessão, para clientes fora do navegador (CLI); no navegador o cookie vai sozinho. */
  readonly sessionCookie?: string | undefined;
}

export interface WwaClientOptions {
  /** Endereço base da API (ex.: `http://localhost:4310`). No navegador, pode ser a origem da página. */
  readonly baseUrl: string;
  /** `fetch` alternativo (testes ou ambientes sem `fetch` global). */
  readonly fetch?: (request: Request) => Promise<Response>;
  /** Seleção atual de identidade, workspace e ambiente, enviada nos cabeçalhos de contexto. */
  readonly selection?: () => WwaSelection;
}

/** Cabeçalhos de contexto de uma seleção (contracts/tenancy-api.md da spec 002). */
export function selectionHeaders(selection: WwaSelection): Record<string, string> {
  const headers: Record<string, string> = {};
  if (selection.devUserId) headers[tenantHeaders.devUser] = selection.devUserId;
  if (selection.workspaceId) headers[tenantHeaders.workspace] = selection.workspaceId;
  if (selection.environment) headers[tenantHeaders.environment] = selection.environment;
  if (selection.sessionCookie) headers.cookie = selection.sessionCookie;
  return headers;
}

/** Cliente tipado pelo contrato: web, desktop, CLI e terceiros usam este cliente, nunca formatos próprios (FR-006). */
export function createWwaClient(options: WwaClientOptions): WwaClient {
  const customFetch = options.fetch;
  const selection = options.selection;
  const link = new RPCLink({
    url: new URL("/rpc", options.baseUrl).toString(),
    ...(customFetch ? { fetch: (request: Request) => customFetch(request) } : {}),
    ...(selection ? { headers: () => selectionHeaders(selection()) } : {}),
  });
  return createORPCClient(link);
}

export type WwaAdminClient = ContractRouterClient<AdminContract>;

/** Cliente do backoffice (spec 008), em `/admin/rpc`; mesma seleção de identidade. */
export function createWwaAdminClient(options: WwaClientOptions): WwaAdminClient {
  const customFetch = options.fetch;
  const selection = options.selection;
  const link = new RPCLink({
    url: new URL("/admin/rpc", options.baseUrl).toString(),
    ...(customFetch ? { fetch: (request: Request) => customFetch(request) } : {}),
    ...(selection ? { headers: () => selectionHeaders(selection()) } : {}),
  });
  return createORPCClient(link);
}
