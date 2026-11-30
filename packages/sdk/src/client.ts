import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import type { Contract } from "@wwa/contracts";

export type WwaClient = ContractRouterClient<Contract>;

export interface WwaClientOptions {
  /** Endereço base da API (ex.: `http://localhost:4310`). No navegador, pode ser a origem da página. */
  readonly baseUrl: string;
  /** `fetch` alternativo (testes ou ambientes sem `fetch` global). */
  readonly fetch?: (request: Request) => Promise<Response>;
}

/** Cliente tipado pelo contrato: web, desktop, CLI e terceiros usam este cliente, nunca formatos próprios (FR-006). */
export function createWwaClient(options: WwaClientOptions): WwaClient {
  const customFetch = options.fetch;
  const link = new RPCLink({
    url: new URL("/rpc", options.baseUrl).toString(),
    ...(customFetch ? { fetch: (request: Request) => customFetch(request) } : {}),
  });
  return createORPCClient(link);
}
