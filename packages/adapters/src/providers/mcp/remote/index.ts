import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { ListToolsResult, McpGateway, McpToolDefinition, PendingAuthorization } from "@wwa/core";
import { createGuardedFetch } from "../../../shared/guarded-fetch.ts";

/**
 * Cliente MCP remoto (spec 127) com o SDK oficial (MIT): Streamable HTTP para listar as tools e `auth()` para a autorização (descoberta
 * RFC 9728, metadados do servidor de autorização, registro dinâmico, PKCE e o parâmetro `resource` da RFC 8707). O estado do OAuth sai
 * daqui como dado (o core lacra no banco); nenhum tipo do SDK sai do provedor.
 */
export function createRemoteMcpGateway(options: { allowInternal: boolean; clientName?: string }): McpGateway {
  const guardedFetch = createGuardedFetch({ allowInternal: options.allowInternal });
  const clientName = options.clientName ?? "WWA+";

  /** Provedor de estado do OAuth em memória, preenchido a partir do que o core guardou. */
  function memoryProvider(redirectUri: string, initial: Partial<PendingAuthorization> = {}) {
    const memo: {
      state: string;
      codeVerifier: string;
      clientInformation: OAuthClientInformationMixed | undefined;
      tokens: OAuthTokens | undefined;
      authorizationUrl: string | null;
    } = {
      state: initial.state ?? "",
      codeVerifier: initial.codeVerifier ?? "",
      clientInformation: initial.clientInformation as OAuthClientInformationMixed | undefined,
      tokens: undefined,
      authorizationUrl: null,
    };
    const provider: OAuthClientProvider = {
      get redirectUrl() {
        return redirectUri;
      },
      get clientMetadata() {
        return {
          client_name: clientName,
          redirect_uris: [redirectUri],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        };
      },
      state: () => memo.state,
      clientInformation: () => memo.clientInformation,
      saveClientInformation: (info) => {
        memo.clientInformation = info;
      },
      tokens: () => memo.tokens,
      saveTokens: (tokens) => {
        memo.tokens = tokens;
      },
      redirectToAuthorization: (url) => {
        memo.authorizationUrl = url.href;
      },
      saveCodeVerifier: (verifier) => {
        memo.codeVerifier = verifier;
      },
      codeVerifier: () => memo.codeVerifier,
    };
    return { provider, memo };
  }

  return {
    async listTools(url, accessToken): Promise<ListToolsResult> {
      const transport = new StreamableHTTPClientTransport(new URL(url), {
        fetch: guardedFetch,
        ...(accessToken === null ? {} : { requestInit: { headers: { authorization: `Bearer ${accessToken}` } } }),
      });
      const client = new Client({ name: clientName, version: "0.1.0" });
      try {
        await client.connect(transport);
        const tools: McpToolDefinition[] = [];
        let cursor: string | undefined;
        do {
          const page = await client.listTools(cursor === undefined ? {} : { cursor });
          for (const t of page.tools) {
            tools.push({
              name: t.name,
              description: t.description ?? "",
              inputSchema: t.inputSchema ?? {},
              annotations: { ...(t.annotations ?? {}) },
            });
          }
          cursor = page.nextCursor;
        } while (cursor !== undefined && tools.length < 1000);
        return { kind: "ok", tools };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const code = (error as { code?: unknown }).code;
        if (code === 401 || /\b401\b|unauthori[sz]ed/i.test(message)) return { kind: "unauthorized" };
        return { kind: "error", message };
      } finally {
        await client.close().catch(() => undefined);
      }
    },

    async startAuthorization({ url, redirectUri, state }) {
      const { provider, memo } = memoryProvider(redirectUri, { state });
      const result = await auth(provider, { serverUrl: url, fetchFn: guardedFetch });
      if (result !== "REDIRECT" || memo.authorizationUrl === null) throw new Error("o servidor não pediu autorização");
      return {
        authorizationUrl: memo.authorizationUrl,
        pending: { state, codeVerifier: memo.codeVerifier, clientInformation: memo.clientInformation ?? null },
      };
    },

    async finishAuthorization({ url, redirectUri, code, pending }) {
      const { provider, memo } = memoryProvider(redirectUri, pending);
      const result = await auth(provider, { serverUrl: url, authorizationCode: code, fetchFn: guardedFetch });
      if (result !== "AUTHORIZED" || memo.tokens === undefined) throw new Error("autorização não concluída");
      return { accessToken: memo.tokens.access_token, refreshToken: memo.tokens.refresh_token ?? null };
    },
  };
}
