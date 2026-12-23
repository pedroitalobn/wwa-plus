import {
  checkRedirect,
  type IssuedTokens,
  redeemCode,
  redeemDevice,
  refreshTokens,
  registerClient,
  sha256Hex,
  startAuthorization,
  startPairing,
  type TenancyStore,
} from "@wwa/core";
import { Effect } from "effect";

const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
const NO_STORE = { "cache-control": "no-store", pragma: "no-cache" };
/** Clientes de navegador chamam estas rotas de outra origem; nenhuma usa cookie, então liberar não expõe sessão. */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-expose-headers": "www-authenticate, retry-after",
};
export const withCors = (response: Response) => {
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
const oauthError = (status: number, error: string, description?: string) =>
  json(status, { error, ...(description === undefined ? {} : { error_description: description }) });

/** Limite por janela de um minuto, em memória: segura abuso num processo só; a borda continua sendo a primeira defesa. */
export function createLimiter(perMinute: number, now: () => number = Date.now) {
  let windowStart = 0;
  let counts = new Map<string, number>();
  return (key: string): boolean => {
    if (now() - windowStart >= 60_000) {
      windowStart = now();
      counts = new Map();
    }
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n <= perMinute;
  };
}

/**
 * Autorização do servidor MCP (spec 116): OAuth 2.1 para cliente público (PKCE S256, registro dinâmico, RFC 9728, 8414 e 8707) e código de
 * dispositivo (RFC 8628). A decisão é da pessoa, na tela `/authorize` ou `/pair` do WWA+; aqui não há cookie nem formulário.
 */
export function createOAuth(deps: {
  store: TenancyStore;
  /** Endereço público do app, sem barra no fim: é o emissor e a origem do `/mcp`. */
  publicUrl: string;
  clientIpHeader?: string;
  log?: (entry: Record<string, unknown>) => void;
}) {
  const { store, publicUrl } = deps;
  const resource = `${publicUrl}/mcp`;
  const perSource = createLimiter(30);
  const everyone = createLimiter(300);
  const source = (request: Request) =>
    request.headers
      .get(deps.clientIpHeader ?? "x-forwarded-for")
      ?.split(",")[0]
      ?.trim() || "?";
  const limited = (request: Request) => !everyone("*") || !perSource(source(request));
  const tooMany = () => json(429, { error: "slow_down" }, { "retry-after": "60" });
  const run = async <A, E extends { _tag: string }>(effect: Effect.Effect<A, E>) => {
    const r = await Effect.runPromise(Effect.result(effect));
    if (r._tag === "Failure" && r.failure._tag === "Unavailable")
      deps.log?.({ level: "error", msg: "autorização indisponível" });
    return r;
  };
  const refused = (tag: string) =>
    tag === "Unavailable" ? oauthError(503, "temporarily_unavailable") : oauthError(400, "invalid_request");
  const tokens = (t: IssuedTokens) =>
    json(200, {
      access_token: t.accessToken,
      token_type: "Bearer",
      expires_in: t.expiresIn,
      refresh_token: t.refreshToken,
      scope: "mcp",
    });

  const protectedResource = {
    resource,
    authorization_servers: [publicUrl],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp"],
    resource_name: "WWA+",
  };
  const authorizationServer = {
    issuer: publicUrl,
    authorization_endpoint: `${publicUrl}/oauth/authorize`,
    token_endpoint: `${publicUrl}/oauth/token`,
    registration_endpoint: `${publicUrl}/oauth/register`,
    revocation_endpoint: `${publicUrl}/oauth/revoke`,
    device_authorization_endpoint: `${publicUrl}/oauth/device`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token", DEVICE_GRANT],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp"],
    authorization_response_iss_parameter_supported: true,
  };

  async function register(request: Request) {
    const body = (await request.json().catch(() => null)) as {
      client_name?: unknown;
      redirect_uris?: unknown;
    } | null;
    const uris = body?.redirect_uris;
    if (!Array.isArray(uris) || !uris.every((u): u is string => typeof u === "string"))
      return oauthError(400, "invalid_redirect_uri");
    const name = typeof body?.client_name === "string" ? body.client_name : "MCP";
    const r = await run(registerClient(store, { name, redirectUris: uris }));
    if (r._tag === "Failure")
      return r.failure._tag === "Unavailable" ? refused("Unavailable") : oauthError(400, "invalid_redirect_uri");
    return json(201, {
      client_id: r.success.id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: r.success.name,
      redirect_uris: r.success.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "mcp",
    });
  }

  async function authorize(url: URL) {
    const q = url.searchParams;
    const redirectUri = q.get("redirect_uri") ?? "";
    // Antes de saber que o retorno é do cliente, erro nenhum volta para ele.
    const client = await run(checkRedirect(store, q.get("client_id") ?? "", redirectUri));
    if (client._tag === "Failure")
      return client.failure._tag === "Unavailable"
        ? refused("Unavailable")
        : oauthError(400, "invalid_request", "unknown client_id or redirect_uri");
    const state = q.get("state");
    const back = (error: string, description: string) => {
      const to = new URL(redirectUri);
      to.searchParams.set("error", error);
      to.searchParams.set("error_description", description);
      to.searchParams.set("iss", publicUrl);
      if (state !== null) to.searchParams.set("state", state);
      return new Response(null, { status: 302, headers: { ...NO_STORE, location: to.href } });
    };
    if (q.get("response_type") !== "code") return back("unsupported_response_type", "use response_type=code");
    if (q.get("code_challenge_method") !== "S256") return back("invalid_request", "PKCE with S256 is required");
    if (q.get("resource") !== null && !sameResource(q.get("resource") ?? ""))
      return back("invalid_target", `use resource=${resource}`);
    const started = await run(
      startAuthorization(store, client.success, { redirectUri, codeChallenge: q.get("code_challenge") ?? "", state }),
    );
    if (started._tag === "Failure")
      return started.failure._tag === "Unavailable"
        ? back("temporarily_unavailable", "try again")
        : back("invalid_request", "invalid code_challenge or state");
    return new Response(null, {
      status: 302,
      headers: { ...NO_STORE, location: `${publicUrl}/authorize?request=${started.success}` },
    });
  }
  /** O recurso é o `/mcp`; alguns clientes mandam só a origem ou uma barra a mais. */
  const sameResource = (value: string) => {
    const clean = value.replace(/\/+$/, "");
    return clean === resource || clean === publicUrl;
  };

  async function token(form: URLSearchParams) {
    const field = (name: string) => form.get(name) ?? "";
    if (form.get("resource") !== null && !sameResource(field("resource"))) return oauthError(400, "invalid_target");
    switch (field("grant_type")) {
      case "authorization_code": {
        const r = await run(
          redeemCode(store, {
            code: field("code"),
            clientId: field("client_id"),
            redirectUri: field("redirect_uri"),
            verifier: field("code_verifier"),
          }),
        );
        if (r._tag === "Failure") return refused("Unavailable");
        return r.success === null ? oauthError(400, "invalid_grant") : tokens(r.success);
      }
      case "refresh_token": {
        const r = await run(
          refreshTokens(store, { refreshToken: field("refresh_token"), clientId: form.get("client_id") }),
        );
        if (r._tag === "Failure") return refused("Unavailable");
        return r.success === null ? oauthError(400, "invalid_grant") : tokens(r.success);
      }
      case DEVICE_GRANT: {
        const r = await run(redeemDevice(store, field("device_code")));
        if (r._tag === "Failure") return refused("Unavailable");
        if (typeof r.success !== "string") return tokens(r.success);
        const code = {
          pending: "authorization_pending",
          slow_down: "slow_down",
          denied: "access_denied",
          expired: "expired_token",
          invalid: "invalid_grant",
        } as const;
        return oauthError(400, code[r.success]);
      }
      default:
        return oauthError(400, "unsupported_grant_type");
    }
  }

  async function device(request: Request, form: URLSearchParams) {
    const r = await run(startPairing(store, form.get("client_name") ?? "wwa mcp"));
    if (r._tag === "Failure") return refused("Unavailable");
    deps.log?.({ level: "info", msg: "pareamento iniciado", source: source(request) });
    return json(200, {
      device_code: r.success.deviceCode,
      user_code: r.success.userCode,
      verification_uri: `${publicUrl}/pair`,
      verification_uri_complete: `${publicUrl}/pair?code=${r.success.userCode}`,
      expires_in: r.success.expiresIn,
      interval: 5,
    });
  }

  const readForm = async (request: Request) => {
    const text = await request.text();
    return new URLSearchParams(text.length > 20_000 ? "" : text);
  };

  /** Atende as rotas de autorização; `null` quando o caminho não é daqui. */
  async function route(request: Request, url: URL): Promise<Response | null> {
    const get = request.method === "GET";
    const post = request.method === "POST";
    if (/^\/\.well-known\/oauth-protected-resource(\/mcp)?$/.test(url.pathname) && get)
      return Response.json(protectedResource);
    if (/^\/\.well-known\/oauth-authorization-server(\/mcp)?$/.test(url.pathname) && get)
      return Response.json(authorizationServer);
    if (!url.pathname.startsWith("/oauth/")) return null;
    if (url.pathname === "/oauth/authorize" && get) return limited(request) ? tooMany() : authorize(url);
    if (url.pathname === "/oauth/register" && post) return limited(request) ? tooMany() : register(request);
    if (url.pathname === "/oauth/token" && post) return token(await readForm(request));
    if (url.pathname === "/oauth/device" && post)
      return limited(request) ? tooMany() : device(request, await readForm(request));
    if (url.pathname === "/oauth/revoke" && post) {
      const value = (await readForm(request)).get("token") ?? "";
      await store.clients.revokeToken(await sha256Hex(value));
      return new Response(null, { status: 200 });
    }
    return json(404, { error: "not_found" });
  }

  return {
    resource,
    metadataUrl: `${publicUrl}/.well-known/oauth-protected-resource/mcp`,
    async handle(request: Request): Promise<Response | null> {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));
      const response = await route(request, url);
      return response === null ? null : withCors(response);
    },
  };
}
