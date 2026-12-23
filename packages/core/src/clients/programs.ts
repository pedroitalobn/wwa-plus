import { Effect } from "effect";
import { sha256Hex } from "../apikeys/programs.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import type { ClientGrant, ClientRequest, ClientSettings, NewClientRequest, OAuthClient, TokenPair } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** Sem vogais nem letras parecidas: não forma palavra e ninguém confunde ao digitar. */
const USER_CODE = "BCDFGHJKLMNPQRSTVWXZ";
const MINUTE = 60_000;
export const GRANT_MS = 10 * MINUTE;
export const ACCESS_MS = 60 * MINUTE;
export const REFRESH_MS = 60 * 24 * 60 * MINUTE;
/** Pedidos esperando por conexão: acima disso o cliente está insistindo, não trabalhando. */
export const PENDING_LIMIT = 50;

/** Pendente fora do prazo aparece vencido: ninguém mais consegue aprovar. */
export const requestStatus = (r: ClientRequest, now = new Date()) =>
  r.status === "pending" && r.expiresAt <= now ? ("expired" as const) : r.status;

const attempt = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({ try: work, catch: (cause) => new Unavailable({ cause }) });
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  attempt(() => store.inTenant(ctx, work));

/** Sorteia sem viés: descarta os bytes que passam do último múltiplo do alfabeto. */
function random(length: number, alphabet: string): string {
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < length) {
    for (const b of globalThis.crypto.getRandomValues(new Uint8Array(length)))
      if (b < limit && out.length < length) out += alphabet[b % alphabet.length];
  }
  return out;
}
const secret = (prefix: string) => `wwa_${prefix}_${random(43, BASE62)}`;

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export interface IssuedTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresIn: number;
}
async function newTokens(now: Date): Promise<{ issued: IssuedTokens; pair: TokenPair }> {
  const accessToken = secret("at");
  const refreshToken = secret("rt");
  return {
    issued: { accessToken, refreshToken, expiresIn: ACCESS_MS / 1000 },
    pair: {
      accessHash: await sha256Hex(accessToken),
      accessUntil: new Date(now.getTime() + ACCESS_MS),
      refreshHash: await sha256Hex(refreshToken),
      refreshUntil: new Date(now.getTime() + REFRESH_MS),
    },
  };
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** `https`, `http` só na própria máquina, ou esquema de aplicativo (`cursor://`); nunca um que o navegador executa ou abre do disco. */
export function isRedirectUri(value: string): boolean {
  if (value.length > 2000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.hash !== "" || url.username !== "" || url.password !== "") return false;
  if (url.protocol === "https:") return true;
  if (url.protocol === "http:") return LOOPBACK.has(url.hostname);
  return (
    /^[a-z][a-z0-9+.-]*:\/\//i.test(value) &&
    !/^(javascript|data|vbscript|file|blob|about|ws|wss|ftp|view-source|chrome|filesystem):$/i.test(url.protocol)
  );
}
/** Igualdade exata; na própria máquina a porta pode mudar (RFC 8252, §7.3). */
function sameRedirect(registered: string, asked: string): boolean {
  if (registered === asked) return true;
  if (!URL.canParse(registered) || !URL.canParse(asked)) return false;
  const a = new URL(registered);
  const b = new URL(asked);
  if (a.protocol !== "http:" || !LOOPBACK.has(a.hostname)) return false;
  a.port = "";
  b.port = "";
  return a.href === b.href;
}

/** Nome que a pessoa lê na tela: uma linha, sem caracteres de controle nem de direção. */
export const cleanName = (name: string, fallback: string) =>
  name
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim() || fallback;

/** Registro dinâmico (RFC 7591): só cliente público. */
export const registerClient = (store: TenancyStore, input: { name: string; redirectUris: readonly string[] }) =>
  Effect.gen(function* () {
    const redirectUris = [...new Set(input.redirectUris)];
    if (redirectUris.length < 1 || redirectUris.length > 10 || !redirectUris.every(isRedirectUri))
      return yield* Effect.fail(new InvalidInput({ field: "redirect_uris" }));
    const client: OAuthClient = {
      id: `wwa_client_${random(24, BASE62)}`,
      name: cleanName(input.name, "MCP"),
      redirectUris,
    };
    yield* attempt(() => store.clients.register(client));
    return client;
  });

/** O cliente existe e o retorno é dele. Sem isso, nada volta para o endereço pedido. */
export const checkRedirect = (store: TenancyStore, clientId: string, redirectUri: string) =>
  Effect.gen(function* () {
    const client = yield* attempt(() => store.clients.client(clientId));
    if (client === null || !client.redirectUris.some((r) => sameRedirect(r, redirectUri)))
      return yield* Effect.fail(new NotFound());
    return client;
  });

export const startAuthorization = (
  store: TenancyStore,
  client: OAuthClient,
  input: { redirectUri: string; codeChallenge: string; state: string | null },
  now = new Date(),
) =>
  Effect.gen(function* () {
    if (!/^[0-9A-Za-z_-]{43}$/.test(input.codeChallenge))
      return yield* Effect.fail(new InvalidInput({ field: "code_challenge" }));
    if ((input.state?.length ?? 0) > 2000) return yield* Effect.fail(new InvalidInput({ field: "state" }));
    return yield* attempt(() =>
      store.clients.createGrant({
        kind: "oauth",
        clientId: client.id,
        clientName: client.name,
        ...input,
        expiresAt: new Date(now.getTime() + GRANT_MS),
      }),
    );
  });

const normalUserCode = (code: string) => code.toUpperCase().replace(/[^A-Z]/g, "");

/** Pareamento (RFC 8628): o terminal mostra `userCode`; a pessoa aprova no WWA+ e o terminal busca a credencial com `deviceCode`. */
export const startPairing = (store: TenancyStore, clientName: string, now = new Date()) =>
  Effect.gen(function* () {
    const deviceCode = secret("dc");
    const code = random(8, USER_CODE);
    const [userCodeHash, deviceCodeHash] = yield* Effect.promise(() =>
      Promise.all([sha256Hex(code), sha256Hex(deviceCode)]),
    );
    yield* attempt(() =>
      store.clients.createGrant({
        kind: "pairing",
        clientName: cleanName(clientName, "MCP"),
        userCodeHash,
        deviceCodeHash,
        expiresAt: new Date(now.getTime() + GRANT_MS),
      }),
    );
    return { deviceCode, userCode: `${code.slice(0, 4)}-${code.slice(4)}`, expiresIn: GRANT_MS / 1000 };
  });

const lookup = (by: { requestId?: string | undefined; code?: string | undefined }) =>
  Effect.gen(function* () {
    if (by.requestId !== undefined && UUID.test(by.requestId)) return { id: by.requestId };
    const code = normalUserCode(by.code ?? "");
    if (code.length !== 8) return yield* Effect.fail(new NotFound());
    return { userCodeHash: yield* Effect.promise(() => sha256Hex(code)) };
  });

/** O pedido que a pessoa está vendo; decidido, vencido ou inexistente é a mesma coisa. */
export const pendingGrant = (
  store: TenancyStore,
  by: { requestId?: string | undefined; code?: string | undefined },
  now = new Date(),
) =>
  Effect.gen(function* () {
    const key = yield* lookup(by);
    const grant = yield* attempt(() => store.clients.grant(key));
    if (grant === null || grant.status !== "pending" || grant.expiresAt <= now)
      return yield* Effect.fail(new NotFound());
    return grant;
  });

/** Endereço de volta com o resultado; o pareamento não volta para lugar nenhum. */
function back(grant: ClientGrant, issuer: string, params: Record<string, string>): string | null {
  if (grant.redirectUri === null) return null;
  const url = new URL(grant.redirectUri);
  for (const [k, v] of Object.entries({ ...params, iss: issuer })) url.searchParams.set(k, v);
  if (grant.state !== null) url.searchParams.set("state", grant.state);
  return url.href;
}

/** A pessoa aprova no workspace e ambiente do contexto (quem chama já passou por `agents.run`). */
export const approveClient = (
  store: TenancyStore,
  ctx: TenantContext,
  by: { requestId?: string | undefined; code?: string | undefined },
  settings: Omit<ClientSettings, "name">,
  issuer: string,
) =>
  Effect.gen(function* () {
    const grant = yield* pendingGrant(store, by);
    const code = grant.kind === "oauth" ? secret("code") : null;
    const codeHash = code === null ? null : yield* Effect.promise(() => sha256Hex(code));
    const connection = yield* inTenant(store, ctx, async (tx) => {
      const created = await tx.approveGrant(grant.id, { ...settings, name: grant.clientName }, codeHash);
      if (created !== null)
        await tx.appendAudit({
          action: "client.approved",
          targetType: "client_connection",
          targetId: created.id,
          data: {
            name: created.name,
            access: created.access,
            toolsets: created.toolsets,
            allowCleanup: created.allowCleanup,
          },
        });
      return created;
    });
    if (connection === null) return yield* Effect.fail(new NotFound());
    return { connection, redirectTo: code === null ? null : back(grant, issuer, { code }) };
  });

export const denyClient = (
  store: TenancyStore,
  by: { requestId?: string | undefined; code?: string | undefined },
  issuer: string,
) =>
  Effect.gen(function* () {
    const grant = yield* pendingGrant(store, by);
    if (!(yield* attempt(() => store.clients.denyGrant(grant.id)))) return yield* Effect.fail(new NotFound());
    return { redirectTo: back(grant, issuer, { error: "access_denied" }) };
  });

export const redeemCode = (
  store: TenancyStore,
  input: { code: string; clientId: string; redirectUri: string; verifier: string },
  now = new Date(),
) =>
  Effect.gen(function* () {
    if (!/^[0-9A-Za-z._~-]{43,128}$/.test(input.verifier)) return null;
    const { issued, pair } = yield* Effect.promise(() => newTokens(now));
    const codeHash = yield* Effect.promise(() => sha256Hex(input.code));
    const codeChallenge = yield* Effect.promise(() => pkceChallenge(input.verifier));
    const ok = yield* attempt(() =>
      store.clients.redeemCode(
        { codeHash, clientId: input.clientId, redirectUri: input.redirectUri, codeChallenge },
        pair,
      ),
    );
    return ok ? issued : null;
  });

export const redeemDevice = (store: TenancyStore, deviceCode: string, now = new Date()) =>
  Effect.gen(function* () {
    const { issued, pair } = yield* Effect.promise(() => newTokens(now));
    const hash = yield* Effect.promise(() => sha256Hex(deviceCode));
    const result = yield* attempt(() => store.clients.redeemDevice(hash, pair));
    return result === "ok" ? issued : result;
  });

export const refreshTokens = (
  store: TenancyStore,
  input: { refreshToken: string; clientId: string | null },
  now = new Date(),
) =>
  Effect.gen(function* () {
    const { issued, pair } = yield* Effect.promise(() => newTokens(now));
    const refreshHash = yield* Effect.promise(() => sha256Hex(input.refreshToken));
    const ok = yield* attempt(() => store.clients.refresh({ refreshHash, clientId: input.clientId }, pair));
    return ok ? issued : null;
  });

export const listClients = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listClientConnections());

/** Quem aprovou revoga a sua; as dos outros, só quem administra agentes (`any`). */
export const revokeClient = (store: TenancyStore, ctx: TenantContext, id: string, any: boolean) =>
  Effect.gen(function* () {
    if (!UUID.test(id)) return yield* Effect.fail(new NotFound());
    const done = yield* inTenant(store, ctx, async (tx) => {
      const found = (await tx.listClientConnections()).find((c) => c.id === id);
      if (found === undefined || (!any && found.createdBy !== ctx.userId)) return false;
      const ok = await tx.revokeClientConnection(id);
      if (ok) await tx.appendAudit({ action: "client.revoked", targetType: "client_connection", targetId: id });
      return ok;
    });
    if (!done) return yield* Effect.fail(new NotFound());
    return { id };
  });

/** O banco guarda as chaves do JSON em outra ordem; a comparação não pode depender dela. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return `{${entries
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
    .join(",")}}`;
}

/** Guarda a ação para uma pessoa decidir; nada roda aqui. */
export const requestAction = (store: TenancyStore, ctx: TenantContext, input: NewClientRequest) =>
  Effect.gen(function* () {
    const created = yield* inTenant(store, ctx, async (tx) => {
      const waiting = (await tx.listClientRequests(200)).filter(
        (r) =>
          r.status === "pending" &&
          r.expiresAt > new Date() &&
          r.connectionId === input.connectionId &&
          r.apiKeyId === input.apiKeyId,
      );
      // O mesmo pedido de novo (cliente que tentou outra vez) volta para o que já espera.
      const same = waiting.find((r) => r.tool === input.tool && canonical(r.arguments) === canonical(input.arguments));
      if (same !== undefined) return same;
      if (waiting.length >= PENDING_LIMIT) return null;
      const request = await tx.insertClientRequest(input);
      await tx.appendAudit({
        action: "client.action_requested",
        targetType: "client_request",
        targetId: request.id,
        data: { tool: input.tool },
      });
      return request;
    });
    if (created === null) return yield* Effect.fail(new Conflict());
    return created;
  });

export const listActionRequests = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, (tx) => tx.listClientRequests(100));

export const getActionRequest = (store: TenancyStore, ctx: TenantContext, id: string) =>
  Effect.gen(function* () {
    const found = UUID.test(id) ? yield* inTenant(store, ctx, (tx) => tx.getClientRequest(id)) : null;
    if (found === null) return yield* Effect.fail(new NotFound());
    return found;
  });

/** Decide uma vez só: a segunda decisão, mesmo ao mesmo tempo, dá `Conflict`. */
export const decideActionRequest = (
  store: TenancyStore,
  ctx: TenantContext,
  id: string,
  decision: "approved" | "refused",
) =>
  Effect.gen(function* () {
    yield* getActionRequest(store, ctx, id);
    const decided = yield* inTenant(store, ctx, async (tx) => {
      const r = await tx.decideClientRequest(id, decision);
      if (r !== null)
        await tx.appendAudit({
          action: decision === "approved" ? "client.action_approved" : "client.action_refused",
          targetType: "client_request",
          targetId: id,
          data: { tool: r.tool },
        });
      return r;
    });
    if (decided === null) return yield* Effect.fail(new Conflict());
    return decided;
  });

export const finishActionRequest = (
  store: TenancyStore,
  ctx: TenantContext,
  id: string,
  result: { ok: boolean; outcome: string },
) =>
  inTenant(store, ctx, async (tx) => {
    await tx.finishClientRequest(id, result.ok, result.outcome.slice(0, 4000));
    await tx.appendAudit({
      action: result.ok ? "client.action_done" : "client.action_failed",
      targetType: "client_request",
      targetId: id,
    });
  });

/** Parada de emergência (spec 116) de um agente ou de todos do workspace e ambiente. */
export const stopAgents = (store: TenancyStore, ctx: TenantContext, agentId: string | null) =>
  Effect.gen(function* () {
    if (agentId !== null && !UUID.test(agentId)) return yield* Effect.fail(new NotFound());
    const done = yield* inTenant(store, ctx, async (tx) => {
      if (agentId !== null && !(await tx.listAgents()).some((a) => a.id === agentId)) return null;
      const stopped = await tx.pauseAgents(agentId);
      for (const id of stopped.agentIds)
        await tx.appendAudit({ action: "agent.paused", targetType: "agent", targetId: id });
      for (const id of stopped.runIds)
        await tx.appendAudit({ action: "run.cancel_requested", targetType: "run", targetId: id });
      return stopped;
    });
    if (done === null) return yield* Effect.fail(new NotFound());
    return { agents: done.agentIds.length, runs: done.runIds.length };
  });

export const resumeAgents = (store: TenancyStore, ctx: TenantContext, agentId: string | null) =>
  Effect.gen(function* () {
    if (agentId !== null && !UUID.test(agentId)) return yield* Effect.fail(new NotFound());
    const resumed = yield* inTenant(store, ctx, async (tx) => {
      if (agentId !== null && !(await tx.listAgents()).some((a) => a.id === agentId)) return null;
      const ids = await tx.resumeAgents(agentId);
      for (const id of ids) await tx.appendAudit({ action: "agent.resumed", targetType: "agent", targetId: id });
      return ids;
    });
    if (resumed === null) return yield* Effect.fail(new NotFound());
    return { agents: resumed.length };
  });

/** Quem está parado e quanto cada agente tem em andamento. */
export const emergencyStatus = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => {
    const runs = (await tx.listRuns(200)).filter(
      (r) => r.status === "queued" || r.status === "running" || r.status === "awaiting_approval",
    );
    return {
      agents: (await tx.listAgents()).map((a) => ({
        id: a.id,
        name: a.name,
        pausedAt: a.pausedAt?.toISOString() ?? null,
        activeRuns: runs.filter((r) => r.agentId === a.id).length,
      })),
    };
  });
