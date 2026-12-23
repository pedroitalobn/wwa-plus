import type {
  ClientAccess,
  ClientConnection,
  ClientGrant,
  ClientRequest,
  ClientRequestStatus,
  ClientStore,
  ClientTx,
  EnvironmentName,
  TenantContext,
  TokenPair,
  Toolset,
} from "@wwa/core";
import type pg from "pg";

interface ConnectionRow {
  id: string;
  kind: "oauth" | "pairing";
  name: string;
  access: ClientAccess;
  toolsets: Toolset[];
  allow_cleanup: boolean;
  locale: string;
  environment: EnvironmentName;
  created_by: string;
  created_at: Date;
  connected_at: Date | null;
  last_used_at: Date | null;
  revoked_at: Date | null;
}
const CONNECTION =
  "id, kind, name, access, toolsets, allow_cleanup, locale, environment, created_by, created_at, connected_at, last_used_at, revoked_at";
const toConnection = (r: ConnectionRow): ClientConnection => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  access: r.access,
  toolsets: r.toolsets,
  allowCleanup: r.allow_cleanup,
  locale: r.locale,
  environment: r.environment,
  createdBy: r.created_by,
  createdAt: r.created_at,
  connectedAt: r.connected_at,
  lastUsedAt: r.last_used_at,
  revokedAt: r.revoked_at,
});

interface RequestRow {
  id: string;
  connection_id: string | null;
  api_key_id: string | null;
  tool: string;
  arguments: Record<string, unknown>;
  details: Record<string, string>;
  status: ClientRequestStatus;
  requested_by: string;
  decided_by: string | null;
  decided_at: Date | null;
  outcome: string | null;
  created_at: Date;
  expires_at: Date;
}
const REQUEST =
  "id, connection_id, api_key_id, tool, arguments, details, status, requested_by, decided_by, decided_at, outcome, created_at, expires_at";
const toRequest = (r: RequestRow): ClientRequest => ({
  id: r.id,
  connectionId: r.connection_id,
  apiKeyId: r.api_key_id,
  tool: r.tool,
  arguments: r.arguments,
  details: r.details,
  status: r.status,
  requestedBy: r.requested_by,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  outcome: r.outcome,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
});

type Transaction = <A>(
  settings: Readonly<Record<string, string>>,
  work: (client: pg.PoolClient) => Promise<A>,
) => Promise<A>;
const pairArgs = (p: TokenPair) => [p.accessHash, p.accessUntil, p.refreshHash, p.refreshUntil];

/** Clientes MCP antes de haver pessoa ou tenant (spec 116): os tokens só passam pelas funções da migração 0034. */
export function createClientStore(transaction: Transaction): ClientStore {
  const one = async <R extends pg.QueryResultRow>(sql: string, args: unknown[]) =>
    (await transaction({}, (c) => c.query<R>(sql, args))).rows[0];
  return {
    async register(input) {
      await one("insert into oauth_clients (id, name, redirect_uris) values ($1, $2, $3)", [
        input.id,
        input.name,
        input.redirectUris,
      ]);
    },
    async client(id) {
      const r = await one<{ id: string; name: string; redirect_uris: string[] }>(
        "select id, name, redirect_uris from oauth_clients where id = $1",
        [id],
      );
      return r === undefined ? null : { id: r.id, name: r.name, redirectUris: r.redirect_uris };
    },
    async createGrant(input) {
      const oauth = input.kind === "oauth" ? input : null;
      const pairing = input.kind === "pairing" ? input : null;
      return transaction({}, async (c) => {
        await c.query("delete from client_grants where expires_at < now() - interval '1 day'");
        const r = await c.query<{ id: string }>(
          `insert into client_grants (kind, client_id, client_name, redirect_uri, code_challenge, state, user_code_hash,
                                      device_code_hash, expires_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
          [
            input.kind,
            oauth?.clientId ?? null,
            input.clientName,
            oauth?.redirectUri ?? null,
            oauth?.codeChallenge ?? null,
            oauth?.state ?? null,
            pairing?.userCodeHash ?? null,
            pairing?.deviceCodeHash ?? null,
            input.expiresAt,
          ],
        );
        const row = r.rows[0];
        if (row === undefined) throw new Error("insert sem retorno");
        return row.id;
      });
    },
    async grant(by) {
      const [column, value] = "id" in by ? ["id", by.id] : ["user_code_hash", by.userCodeHash];
      const r = await one<{
        id: string;
        kind: "oauth" | "pairing";
        client_id: string | null;
        client_name: string;
        redirect_uri: string | null;
        state: string | null;
        status: ClientGrant["status"];
        expires_at: Date;
      }>(
        `select id, kind, client_id, client_name, redirect_uri, state, status, expires_at from client_grants where ${column} = $1`,
        [value],
      );
      return r === undefined
        ? null
        : {
            id: r.id,
            kind: r.kind,
            clientId: r.client_id,
            clientName: r.client_name,
            redirectUri: r.redirect_uri,
            state: r.state,
            status: r.status,
            expiresAt: r.expires_at,
          };
    },
    async denyGrant(id) {
      const r = await one(
        "update client_grants set status = 'denied' where id = $1 and status = 'pending' and expires_at > now() returning id",
        [id],
      );
      return r !== undefined;
    },
    async redeemCode(input, pair) {
      const r = await one<{ ok: boolean }>("select wwa_client_redeem_code($1, $2, $3, $4, $5, $6, $7, $8) as ok", [
        input.codeHash,
        input.clientId,
        input.redirectUri,
        input.codeChallenge,
        ...pairArgs(pair),
      ]);
      return r?.ok === true;
    },
    async redeemDevice(hash, pair) {
      const r = await one<{ status: Awaited<ReturnType<ClientStore["redeemDevice"]>> }>(
        "select wwa_client_redeem_device($1, $2, $3, $4, $5) as status",
        [hash, ...pairArgs(pair)],
      );
      return r?.status ?? "invalid";
    },
    async refresh(input, pair) {
      const r = await one<{ ok: boolean }>("select wwa_client_refresh($1, $2, $3, $4, $5, $6) as ok", [
        input.refreshHash,
        input.clientId,
        ...pairArgs(pair),
      ]);
      return r?.ok === true;
    },
    async resolve(hash) {
      const r = await one<{
        id: string;
        user_id: string;
        organization_id: string;
        workspace_id: string;
        environment: EnvironmentName;
        name: string;
        access: ClientAccess;
        toolsets: Toolset[];
        allow_cleanup: boolean;
        locale: string;
      }>("select * from wwa_client_token_lookup($1)", [hash]);
      return r === undefined
        ? null
        : {
            id: r.id,
            userId: r.user_id,
            organizationId: r.organization_id,
            workspaceId: r.workspace_id,
            environment: r.environment,
            name: r.name,
            access: r.access,
            toolsets: r.toolsets,
            allowCleanup: r.allow_cleanup,
            locale: r.locale,
          };
    },
    async revokeToken(hash) {
      await one("select wwa_client_token_revoke($1)", [hash]);
    },
  };
}

/** A parte dos clientes MCP na transação do tenant. `scope` filtra por organização, workspace e ambiente em $1 a $3. */
export function clientOps(
  c: pg.PoolClient,
  ctx: TenantContext,
  scope: string,
  scopeArgs: readonly unknown[],
): ClientTx {
  const tenant = [ctx.partnerId, ctx.enterpriseId, ctx.organizationId, ctx.workspaceId, ctx.environment];
  return {
    async approveGrant(grantId, settings, codeHash) {
      // A trava da linha impede duas pessoas de aprovarem o mesmo pedido.
      const grant = (
        await c.query<{ client_id: string | null; kind: string }>(
          "select client_id, kind from client_grants where id = $1 and status = 'pending' and expires_at > now() for update",
          [grantId],
        )
      ).rows[0];
      if (grant === undefined) return null;
      const row = (
        await c.query<ConnectionRow>(
          `insert into client_connections (partner_id, enterprise_id, organization_id, workspace_id, environment, client_id, kind, name,
                                           access, toolsets, allow_cleanup, locale, created_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning ${CONNECTION}`,
          [
            ...tenant,
            grant.client_id,
            grant.kind,
            settings.name,
            settings.access,
            settings.toolsets,
            settings.allowCleanup,
            settings.locale,
            ctx.userId,
          ],
        )
      ).rows[0];
      if (row === undefined) throw new Error("insert sem retorno");
      await c.query("update client_grants set status = 'approved', connection_id = $2, code_hash = $3 where id = $1", [
        grantId,
        row.id,
        codeHash,
      ]);
      return toConnection(row);
    },
    async listClientConnections() {
      const r = await c.query<ConnectionRow>(
        `select ${CONNECTION} from client_connections where ${scope} and connected_at is not null order by created_at desc, id`,
        [...scopeArgs],
      );
      return r.rows.map(toConnection);
    },
    async revokeClientConnection(id) {
      const r = await c.query(
        `update client_connections set revoked_at = now() where ${scope} and id = $4 and revoked_at is null`,
        [...scopeArgs, id],
      );
      return r.rowCount === 1;
    },
    async insertClientRequest(input) {
      const row = (
        await c.query<RequestRow>(
          `insert into client_requests (partner_id, enterprise_id, organization_id, workspace_id, environment, connection_id, api_key_id,
                                        tool, arguments, details, requested_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning ${REQUEST}`,
          [
            ...tenant,
            input.connectionId,
            input.apiKeyId,
            input.tool,
            JSON.stringify(input.arguments),
            JSON.stringify(input.details),
            ctx.userId,
          ],
        )
      ).rows[0];
      if (row === undefined) throw new Error("insert sem retorno");
      return toRequest(row);
    },
    async listClientRequests(limit) {
      const r = await c.query<RequestRow>(
        `select ${REQUEST} from client_requests where ${scope} order by created_at desc, id limit $4`,
        [...scopeArgs, limit],
      );
      return r.rows.map(toRequest);
    },
    async getClientRequest(id) {
      const row = (
        await c.query<RequestRow>(`select ${REQUEST} from client_requests where ${scope} and id = $4`, [
          ...scopeArgs,
          id,
        ])
      ).rows[0];
      return row === undefined ? null : toRequest(row);
    },
    async decideClientRequest(id, decision) {
      const row = (
        await c.query<RequestRow>(
          `update client_requests set status = $5, decided_by = $6, decided_at = now()
            where ${scope} and id = $4 and status = 'pending' and expires_at > now() returning ${REQUEST}`,
          [...scopeArgs, id, decision, ctx.userId],
        )
      ).rows[0];
      return row === undefined ? null : toRequest(row);
    },
    async finishClientRequest(id, ok, outcome) {
      await c.query(
        `update client_requests set status = $5, outcome = $6, finished_at = now()
          where ${scope} and id = $4 and status = 'approved'`,
        [...scopeArgs, id, ok ? "done" : "failed", outcome],
      );
    },
    async pauseAgents(agentId) {
      const agents = await c.query<{ id: string }>(
        `update agents set paused_at = now(), paused_by = $5
          where ${scope} and archived_at is null and paused_at is null and ($4::uuid is null or id = $4) returning id`,
        [...scopeArgs, agentId, ctx.userId],
      );
      // Também o que começou antes numa parada anterior: parar de novo sempre corta o que ainda roda.
      const runs = await c.query<{ id: string }>(
        `update agent_runs set cancel_requested = true
          where ${scope} and ($4::uuid is null or agent_id = $4) and not cancel_requested
            and status in ('queued', 'running', 'awaiting_approval') returning id`,
        [...scopeArgs, agentId],
      );
      return { agentIds: agents.rows.map((r) => r.id), runIds: runs.rows.map((r) => r.id) };
    },
    async resumeAgents(agentId) {
      const r = await c.query<{ id: string }>(
        `update agents set paused_at = null, paused_by = null
          where ${scope} and paused_at is not null and ($4::uuid is null or id = $4) returning id`,
        [...scopeArgs, agentId],
      );
      return r.rows.map((x) => x.id);
    },
  };
}
