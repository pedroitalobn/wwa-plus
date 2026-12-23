import type { TenantContext } from "../tenancy/types.ts";
import type {
  ClientConnection,
  ClientGrant,
  ClientRequest,
  ClientStore,
  ClientTx,
  OAuthClient,
  TokenPair,
} from "./types.ts";

type Placed = { organizationId: string; workspaceId: string };
interface StoredGrant extends ClientGrant {
  readonly codeChallenge: string | null;
  readonly userCodeHash: string | null;
  readonly deviceCodeHash: string | null;
  readonly codeHash: string | null;
  readonly connectionId: string | null;
  readonly polledAt: number;
}

/** Clientes MCP na memória (spec 116), com as mesmas regras das funções da migração 0034. */
export function createMemoryClients(deps: {
  now: () => Date;
  nextId: () => string;
  isMember: (userId: string, organizationId: string) => boolean;
}) {
  const { now, nextId } = deps;
  const clients = new Map<string, OAuthClient>();
  const grants: StoredGrant[] = [];
  const connections: (ClientConnection & Placed)[] = [];
  const tokens = new Map<
    string,
    { connectionId: string; kind: "access" | "refresh"; until: Date; usedAt: Date | null }
  >();
  const requests: (ClientRequest & Placed & { environment: string })[] = [];

  const patch = <T extends { id: string }>(list: T[], id: string, change: Partial<T>) => {
    const i = list.findIndex((x) => x.id === id);
    const found = list[i];
    if (found === undefined) return null;
    const next = { ...found, ...change };
    list[i] = next;
    return next;
  };
  const revoke = (id: string | null) => {
    const c = connections.find((x) => x.id === id && x.revokedAt === null);
    if (c !== undefined) patch(connections, c.id, { revokedAt: now() });
    return c !== undefined;
  };
  const keep = (connectionId: string, pair: TokenPair) => {
    tokens.set(pair.accessHash, { connectionId, kind: "access", until: pair.accessUntil, usedAt: null });
    tokens.set(pair.refreshHash, { connectionId, kind: "refresh", until: pair.refreshUntil, usedAt: null });
  };
  const connect = (g: StoredGrant, pair: TokenPair) => {
    patch(grants, g.id, { status: "used" });
    const c = connections.find((x) => x.id === g.connectionId && x.revokedAt === null);
    if (c === undefined) return false;
    patch(connections, c.id, { connectedAt: now() });
    keep(c.id, pair);
    return true;
  };

  const store: ClientStore = {
    async register(input) {
      clients.set(input.id, input);
    },
    async client(id) {
      return clients.get(id) ?? null;
    },
    async createGrant(input) {
      const id = nextId();
      grants.push({
        id,
        kind: input.kind,
        clientName: input.clientName,
        clientId: input.kind === "oauth" ? input.clientId : null,
        redirectUri: input.kind === "oauth" ? input.redirectUri : null,
        codeChallenge: input.kind === "oauth" ? input.codeChallenge : null,
        state: input.kind === "oauth" ? input.state : null,
        userCodeHash: input.kind === "pairing" ? input.userCodeHash : null,
        deviceCodeHash: input.kind === "pairing" ? input.deviceCodeHash : null,
        status: "pending",
        codeHash: null,
        connectionId: null,
        polledAt: 0,
        expiresAt: input.expiresAt,
      });
      return id;
    },
    async grant(by) {
      return grants.find((g) => ("id" in by ? g.id === by.id : g.userCodeHash === by.userCodeHash)) ?? null;
    },
    async denyGrant(id) {
      const g = grants.find((x) => x.id === id && x.status === "pending" && x.expiresAt > now());
      return g !== undefined && patch(grants, id, { status: "denied" }) !== null;
    },
    async redeemCode(input, pair) {
      const g = grants.find((x) => x.codeHash === input.codeHash && x.clientId === input.clientId);
      if (g === undefined) return false;
      if (g.status === "used") {
        revoke(g.connectionId);
        return false;
      }
      if (
        g.status !== "approved" ||
        g.expiresAt < now() ||
        g.redirectUri !== input.redirectUri ||
        g.codeChallenge !== input.codeChallenge
      )
        return false;
      return connect(g, pair);
    },
    async redeemDevice(hash, pair) {
      const g = grants.find((x) => x.deviceCodeHash === hash);
      if (g === undefined || g.status === "used") return "invalid";
      if (g.expiresAt < now()) return "expired";
      if (g.status === "denied") return "denied";
      if (g.status === "pending") {
        patch(grants, g.id, { polledAt: now().getTime() });
        return g.polledAt > now().getTime() - 3000 ? "slow_down" : "pending";
      }
      return connect(g, pair) ? "ok" : "denied";
    },
    async refresh(input, pair) {
      const t = tokens.get(input.refreshHash);
      const c = connections.find((x) => x.id === t?.connectionId);
      if (t === undefined || t.kind !== "refresh" || t.until < now() || c === undefined) return false;
      const clientId = grants.find((g) => g.connectionId === c.id)?.clientId ?? null;
      if (c.revokedAt !== null || clientId !== input.clientId) return false;
      if (t.usedAt !== null && t.usedAt.getTime() < now().getTime() - 30_000) {
        revoke(c.id);
        return false;
      }
      tokens.set(input.refreshHash, { ...t, usedAt: t.usedAt ?? now() });
      keep(c.id, pair);
      return true;
    },
    async resolve(hash) {
      const t = tokens.get(hash);
      const c = connections.find((x) => x.id === t?.connectionId && x.revokedAt === null);
      if (t === undefined || t.kind !== "access" || t.until <= now() || c === undefined) return null;
      if (!deps.isMember(c.createdBy, c.organizationId)) return null;
      patch(connections, c.id, { lastUsedAt: now() });
      const { id, organizationId, workspaceId, environment, name, access, toolsets, allowCleanup, locale } = c;
      return {
        id,
        userId: c.createdBy,
        organizationId,
        workspaceId,
        environment,
        name,
        access,
        toolsets,
        allowCleanup,
        locale,
      };
    },
    async revokeToken(hash) {
      revoke(tokens.get(hash)?.connectionId ?? null);
    },
  };

  const tx = (ctx: TenantContext): Omit<ClientTx, "pauseAgents" | "resumeAgents"> => {
    const here = (x: Placed & { environment: string }) =>
      x.organizationId === ctx.organizationId && x.workspaceId === ctx.workspaceId && x.environment === ctx.environment;
    const show = <T extends Placed>({ organizationId: _o, workspaceId: _w, ...rest }: T) => rest;
    const request = (id: string) => requests.find((r) => r.id === id && here(r));
    return {
      async approveGrant(grantId, settings, codeHash) {
        const g = grants.find((x) => x.id === grantId && x.status === "pending" && x.expiresAt > now());
        if (g === undefined) return null;
        const c = {
          id: nextId(),
          kind: g.kind,
          ...settings,
          environment: ctx.environment,
          createdBy: ctx.userId,
          createdAt: now(),
          connectedAt: null,
          lastUsedAt: null,
          revokedAt: null,
          organizationId: ctx.organizationId,
          workspaceId: ctx.workspaceId,
        };
        connections.push(c);
        patch(grants, g.id, { status: "approved", connectionId: c.id, codeHash });
        return show(c);
      },
      async listClientConnections() {
        return connections
          .filter((c) => here(c) && c.connectedAt !== null)
          .map(show)
          .reverse();
      },
      async revokeClientConnection(id) {
        return connections.some((c) => c.id === id && here(c)) && revoke(id);
      },
      async insertClientRequest(input) {
        const at = now();
        const r = {
          id: nextId(),
          ...input,
          status: "pending" as const,
          requestedBy: ctx.userId,
          decidedBy: null,
          decidedAt: null,
          outcome: null,
          createdAt: at,
          expiresAt: new Date(at.getTime() + 7 * 86_400_000),
          organizationId: ctx.organizationId,
          workspaceId: ctx.workspaceId,
          environment: ctx.environment,
        };
        requests.push(r);
        const { environment: _e, ...visible } = show(r);
        return visible;
      },
      async listClientRequests(limit) {
        return requests
          .filter(here)
          .map(({ environment: _e, ...r }) => show(r))
          .reverse()
          .slice(0, limit);
      },
      async getClientRequest(id) {
        const r = request(id);
        if (r === undefined) return null;
        const { environment: _e, ...visible } = show(r);
        return visible;
      },
      async decideClientRequest(id, decision) {
        const r = request(id);
        if (r === undefined || r.status !== "pending" || r.expiresAt <= now()) return null;
        const next = patch(requests, id, { status: decision, decidedBy: ctx.userId, decidedAt: now() });
        if (next === null) return null;
        const { environment: _e, ...visible } = show(next);
        return visible;
      },
      async finishClientRequest(id, ok, outcome) {
        if (request(id)?.status === "approved") patch(requests, id, { status: ok ? "done" : "failed", outcome });
      },
    };
  };
  return { store, tx };
}
