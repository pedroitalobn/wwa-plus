import {
  AccessNameTaken,
  type AccessTx,
  type Assignment,
  type AssignmentScope,
  type AuditRecord,
  type EnvironmentName,
  type Grants,
  type Identity,
  type IdentityResolver,
  type JobFunction,
  type NoteRecord,
  type Permission,
  ProxyNameTaken,
  type ProxyProfileRecord,
  type Reach,
  type RoleRef,
  type TenancyStore,
  type TenantContext,
  type TenantTx,
} from "@wwa/core";
import pg from "pg";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface NoteRow {
  id: string;
  title: string;
  body: string;
  environment: EnvironmentName;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

interface AuditRow {
  id: string;
  actor_id: string;
  actor_kind: "person" | "agent";
  action: string;
  target_type: string;
  target_id: string;
  at: Date;
  environment: EnvironmentName;
}

interface ProxyRow {
  id: string;
  name: string;
  kind: ProxyProfileRecord["kind"];
  host: string;
  port: number;
  credentials_sealed: string | null;
  is_default: boolean;
  created_at: Date;
}

const PROXY_COLUMNS = "id, name, kind, host, port, credentials_sealed, is_default, created_at";

const toProxy = (r: ProxyRow): ProxyProfileRecord => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  host: r.host,
  port: r.port,
  hasCredentials: r.credentials_sealed !== null,
  isDefault: r.is_default,
  createdAt: r.created_at,
});

const withSecret = (r: ProxyRow | undefined) =>
  r === undefined ? null : { profile: toProxy(r), credentialsSealed: r.credentials_sealed };

const NOTE_COLUMNS = "id, title, body, environment, created_by, created_at, updated_at";

const toNote = (r: NoteRow): NoteRecord => ({
  id: r.id,
  title: r.title,
  body: r.body,
  environment: r.environment,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toAudit = (r: AuditRow): AuditRecord => ({
  id: r.id,
  actorId: r.actor_id,
  actorKind: r.actor_kind,
  action: r.action,
  targetType: r.target_type,
  targetId: r.target_id,
  at: r.at,
  environment: r.environment,
});

interface AssignmentRow {
  id: string;
  user_id: string;
  function_id: string;
  scope_type: string;
  scope_workspace_id: string | null;
  created_at: Date;
}

const ASSIGNMENT_COLUMNS = "id, user_id, function_id, scope_type, scope_workspace_id, created_at";

const toScope = (r: { scope_type: string; scope_workspace_id: string | null }): AssignmentScope =>
  r.scope_type === "workspace" && r.scope_workspace_id !== null
    ? { type: "workspace", workspaceId: r.scope_workspace_id }
    : { type: "organization" };

const toAssignment = (r: AssignmentRow): Assignment => ({
  id: r.id,
  userId: r.user_id,
  functionId: r.function_id,
  scope: toScope(r),
  createdAt: r.created_at,
});

export interface PostgresTenancy {
  readonly store: TenancyStore;
  readonly devIdentities: IdentityResolver;
  close(): Promise<void>;
}

/**
 * Tenancy sobre Postgres com o papel da aplicação (sem BYPASSRLS). Todo acesso abre uma transação e grava o contexto com
 * `set_config(..., true)`, que some no fim dela: conexões do pool nunca carregam o contexto de outro pedido.
 */
export function createPostgresTenancy(
  appConnectionString: string,
  options: { max?: number; devUserHeader?: string } = {},
): PostgresTenancy {
  const devUserHeader = options.devUserHeader ?? "x-wwa-dev-user";
  const pool = new pg.Pool({ connectionString: appConnectionString, max: options.max ?? 10 });
  // Conexão ociosa derrubada pelo servidor: o pool descarta e abre outra no próximo pedido (sem isso o processo cai).
  pool.on("error", () => undefined);

  async function transaction<A>(
    settings: Readonly<Record<string, string>>,
    work: (client: pg.PoolClient) => Promise<A>,
  ): Promise<A> {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const entries = Object.entries(settings);
      if (entries.length > 0) {
        const sql = entries.map((_, i) => `set_config($${2 * i + 1}, $${2 * i + 2}, true)`).join(", ");
        await client.query(
          `select ${sql}`,
          entries.flatMap(([k, v]) => [`wwa.${k}`, v]),
        );
      }
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  const store: TenancyStore = {
    reach(userId) {
      if (!UUID.test(userId)) return Promise.resolve(null);
      return transaction({ user_id: userId }, async (c): Promise<Reach | null> => {
        const row = (
          await c.query<{ id: string; name: string; email: string; two_factor_enabled: boolean }>(
            "select id, name, email, two_factor_enabled from users where id = wwa_ctx_uuid('user_id')",
          )
        ).rows[0];
        if (row === undefined) return null;
        const user = { id: row.id, name: row.name, email: row.email, twoFactorEnabled: row.two_factor_enabled };
        const rows = (
          await c.query<{
            org_id: string;
            org_name: string;
            role: "owner" | "member";
            require_two_factor: boolean;
            ent_id: string;
            ent_name: string;
            ws_id: string | null;
            ws_name: string | null;
            ws_slug: string | null;
          }>(
            `select o.id as org_id, o.name as org_name, m.role, o.require_two_factor, e.id as ent_id, e.name as ent_name,
                    w.id as ws_id, w.name as ws_name, w.slug as ws_slug
               from organizations o
               join organization_members m on m.organization_id = o.id and m.user_id = wwa_ctx_uuid('user_id')
               join enterprises e on e.id = o.enterprise_id
               left join workspaces w on w.organization_id = o.id and w.archived_at is null
              order by o.name, o.id, w.name, w.id`,
          )
        ).rows;
        const organizations = new Map<
          string,
          Reach["organizations"][number] & { workspaces: Reach["organizations"][number]["workspaces"][number][] }
        >();
        for (const r of rows) {
          let org = organizations.get(r.org_id);
          if (org === undefined) {
            org = {
              id: r.org_id,
              name: r.org_name,
              role: r.role,
              requireTwoFactor: r.require_two_factor,
              enterprise: { id: r.ent_id, name: r.ent_name },
              workspaces: [],
            };
            organizations.set(r.org_id, org);
          }
          if (r.ws_id !== null && r.ws_name !== null && r.ws_slug !== null) {
            org.workspaces.push({ id: r.ws_id, name: r.ws_name, slug: r.ws_slug });
          }
        }
        return { user, organizations: [...organizations.values()] };
      });
    },

    placement(userId, workspaceId) {
      if (!UUID.test(userId) || !UUID.test(workspaceId)) return Promise.resolve(null);
      return transaction({ user_id: userId }, async (c) => {
        const row = (
          await c.query<{
            partner_id: string;
            enterprise_id: string;
            organization_id: string;
            id: string;
            require_two_factor: boolean;
            two_factor_enabled: boolean;
          }>(
            `select w.partner_id, w.enterprise_id, w.organization_id, w.id, o.require_two_factor,
                    (select u.two_factor_enabled from users u where u.id = wwa_ctx_uuid('user_id')) as two_factor_enabled
               from workspaces w join organizations o on o.id = w.organization_id
              where w.id = $1 and w.archived_at is null`,
            [workspaceId],
          )
        ).rows[0];
        return row === undefined
          ? null
          : {
              partnerId: row.partner_id,
              enterpriseId: row.enterprise_id,
              organizationId: row.organization_id,
              workspaceId: row.id,
              requireTwoFactor: row.require_two_factor,
              twoFactorEnabled: row.two_factor_enabled === true,
            };
      });
    },

    setRequireTwoFactor(userId, organizationId, required) {
      if (!UUID.test(userId) || !UUID.test(organizationId)) return Promise.resolve(null);
      return transaction({ user_id: userId, organization_id: organizationId }, async (c) => {
        const member = (
          await c.query(
            "select 1 from organization_members where organization_id = $1 and user_id = wwa_ctx_uuid('user_id')",
            [organizationId],
          )
        ).rows[0];
        if (member === undefined) return null;
        const org = (
          await c.query<{ partner_id: string; enterprise_id: string }>(
            "update organizations set require_two_factor = $2 where id = $1 returning partner_id, enterprise_id",
            [organizationId, required],
          )
        ).rows[0];
        if (org === undefined) return null;
        await c.query(
          `insert into organization_audit_log (partner_id, enterprise_id, organization_id, actor_id, action, target_type, target_id, data)
           values ($1, $2, $3, $4, $5, 'organization', $3, $6)`,
          [
            org.partner_id,
            org.enterprise_id,
            organizationId,
            userId,
            required ? "organization.two_factor_required" : "organization.two_factor_optional",
            JSON.stringify({ requireTwoFactor: required }),
          ],
        );
        return "ok" as const;
      });
    },

    grants(userId, organizationId): Promise<Grants> {
      const none: Grants = { isMember: false, isOwner: false, assignments: [], customRoles: {} };
      if (!UUID.test(userId) || !UUID.test(organizationId)) return Promise.resolve(none);
      return transaction({ user_id: userId, organization_id: organizationId }, async (c) => {
        const member = (
          await c.query<{ role: string }>(
            "select role from organization_members where organization_id = $1 and user_id = wwa_ctx_uuid('user_id')",
            [organizationId],
          )
        ).rows[0];
        if (member === undefined) return none;
        const roles = await c.query<{ id: string; permissions: string[] }>(
          "select id, permissions from roles where organization_id = $1",
          [organizationId],
        );
        const rows = await c.query<{
          id: string;
          scope_type: string;
          scope_workspace_id: string | null;
          refs: string[];
        }>(
          `select a.id, a.scope_type, a.scope_workspace_id,
                  coalesce(array_agg(coalesce('system:' || r.system_role, r.role_id::text)) filter (where r.id is not null), '{}') as refs
             from function_assignments a left join job_function_roles r on r.function_id = a.function_id
            where a.organization_id = $1 and a.user_id = wwa_ctx_uuid('user_id')
            group by a.id`,
          [organizationId],
        );
        return {
          isMember: true,
          isOwner: member.role === "owner",
          customRoles: Object.fromEntries(roles.rows.map((r) => [r.id, r.permissions as Permission[]])),
          assignments: rows.rows.map((r) => ({ scope: toScope(r), roles: r.refs as RoleRef[] })),
        };
      });
    },

    inOrganization<A>(userId: string, organizationId: string, work: (tx: AccessTx) => Promise<A>): Promise<A | null> {
      if (!UUID.test(userId) || !UUID.test(organizationId)) return Promise.resolve(null);
      return transaction({ user_id: userId, organization_id: organizationId }, async (c) => {
        const org = (
          await c.query<{ partner_id: string; enterprise_id: string }>(
            `select o.partner_id, o.enterprise_id from organizations o
               join organization_members m on m.organization_id = o.id and m.user_id = wwa_ctx_uuid('user_id')
              where o.id = $1`,
            [organizationId],
          )
        ).rows[0];
        if (org === undefined) return null;
        const nameTaken = async <T>(savepoint: string, constraint: string, run: () => Promise<T>): Promise<T> => {
          await c.query(`savepoint ${savepoint}`);
          try {
            const value = await run();
            await c.query(`release savepoint ${savepoint}`);
            return value;
          } catch (error) {
            await c.query(`rollback to savepoint ${savepoint}`);
            const e = error as { code?: string; constraint?: string };
            if (e.code === "23505" && e.constraint === constraint) throw new AccessNameTaken();
            throw error;
          }
        };
        const listFunctions = async (id?: string): Promise<JobFunction[]> => {
          const r = await c.query<{ id: string; name: string; refs: string[] }>(
            `select f.id, f.name,
                    coalesce(array_agg(coalesce('system:' || r.system_role, r.role_id::text) order by r.system_role nulls last, r.role_id)
                             filter (where r.id is not null), '{}') as refs
               from job_functions f left join job_function_roles r on r.function_id = f.id
              where f.organization_id = $1 and ($2::uuid is null or f.id = $2)
              group by f.id order by f.name, f.id`,
            [organizationId, id ?? null],
          );
          return r.rows.map((x) => ({ id: x.id, name: x.name, roles: x.refs as RoleRef[] }));
        };
        const tx: AccessTx = {
          async listRoles() {
            const r = await c.query<{ id: string; name: string; permissions: string[] }>(
              "select id, name, permissions from roles where organization_id = $1 order by name, id",
              [organizationId],
            );
            return r.rows.map((x) => ({ id: x.id, name: x.name, permissions: x.permissions as Permission[] }));
          },
          createRole(input) {
            return nameTaken("role_insert", "roles_organization_id_name_key", async () => {
              const r = await c.query<{ id: string }>(
                `insert into roles (partner_id, enterprise_id, organization_id, name, permissions)
                 values ($1, $2, $3, $4, $5) returning id`,
                [org.partner_id, org.enterprise_id, organizationId, input.name, input.permissions],
              );
              const id = r.rows[0]?.id;
              if (id === undefined) throw new Error("insert sem retorno");
              return { id, name: input.name, permissions: [...input.permissions] };
            });
          },
          async deleteRole(id) {
            const exists = await c.query("select 1 from roles where organization_id = $1 and id = $2", [
              organizationId,
              id,
            ]);
            if (exists.rowCount !== 1) return "not_found";
            const used = await c.query("select 1 from job_function_roles where organization_id = $1 and role_id = $2", [
              organizationId,
              id,
            ]);
            if ((used.rowCount ?? 0) > 0) return "in_use";
            await c.query("delete from roles where organization_id = $1 and id = $2", [organizationId, id]);
            return "ok";
          },
          listFunctions: () => listFunctions(),
          async createFunction(input) {
            const custom = input.roles.filter((r) => !r.startsWith("system:"));
            if (custom.length > 0) {
              const found = await c.query("select 1 from roles where organization_id = $1 and id = any($2::uuid[])", [
                organizationId,
                custom,
              ]);
              if (found.rowCount !== custom.length) return null;
            }
            const id = await nameTaken("function_insert", "job_functions_organization_id_name_key", async () => {
              const r = await c.query<{ id: string }>(
                `insert into job_functions (partner_id, enterprise_id, organization_id, name)
                 values ($1, $2, $3, $4) returning id`,
                [org.partner_id, org.enterprise_id, organizationId, input.name],
              );
              const fid = r.rows[0]?.id;
              if (fid === undefined) throw new Error("insert sem retorno");
              return fid;
            });
            for (const ref of input.roles) {
              const system = ref.startsWith("system:") ? ref.slice("system:".length) : null;
              await c.query(
                "insert into job_function_roles (organization_id, function_id, system_role, role_id) values ($1, $2, $3, $4)",
                [organizationId, id, system, system === null ? ref : null],
              );
            }
            return { id, name: input.name, roles: [...input.roles] };
          },
          async deleteFunction(id) {
            const r = await c.query("delete from job_functions where organization_id = $1 and id = $2", [
              organizationId,
              id,
            ]);
            return r.rowCount === 1;
          },
          async listAssignments() {
            const r = await c.query<AssignmentRow>(
              `select ${ASSIGNMENT_COLUMNS} from function_assignments where organization_id = $1 order by created_at, id`,
              [organizationId],
            );
            return r.rows.map(toAssignment);
          },
          async assign(input) {
            const member = await c.query(
              "select 1 from organization_members where organization_id = $1 and user_id = $2",
              [organizationId, input.userId],
            );
            if (member.rowCount !== 1) return "not_member";
            const fn = await c.query("select 1 from job_functions where organization_id = $1 and id = $2", [
              organizationId,
              input.functionId,
            ]);
            if (fn.rowCount !== 1) return "not_found";
            const ws = input.scope.type === "workspace" ? input.scope.workspaceId : null;
            if (ws !== null) {
              const found = await c.query(
                "select 1 from workspaces where organization_id = $1 and id = $2 and archived_at is null",
                [organizationId, ws],
              );
              if (found.rowCount !== 1) return "not_found";
            }
            const inserted = await c.query<AssignmentRow>(
              `insert into function_assignments (partner_id, enterprise_id, organization_id, user_id, function_id, scope_type,
                                                 scope_workspace_id, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, wwa_ctx_uuid('user_id'))
               on conflict do nothing returning ${ASSIGNMENT_COLUMNS}`,
              [org.partner_id, org.enterprise_id, organizationId, input.userId, input.functionId, input.scope.type, ws],
            );
            const row =
              inserted.rows[0] ??
              (
                await c.query<AssignmentRow>(
                  `select ${ASSIGNMENT_COLUMNS} from function_assignments
                    where organization_id = $1 and user_id = $2 and function_id = $3 and scope_type = $4
                      and scope_workspace_id is not distinct from $5`,
                  [organizationId, input.userId, input.functionId, input.scope.type, ws],
                )
              ).rows[0];
            if (row === undefined) throw new Error("atribuição sem retorno");
            return toAssignment(row);
          },
          async unassign(id) {
            const r = await c.query("delete from function_assignments where organization_id = $1 and id = $2", [
              organizationId,
              id,
            ]);
            return r.rowCount === 1;
          },
          async listMembers() {
            const r = await c.query<{ user_id: string; name: string; email: string; role: string }>(
              `select m.user_id, u.name, u.email, m.role
                 from organization_members m join users u on u.id = m.user_id
                where m.organization_id = $1 order by u.name, u.id`,
              [organizationId],
            );
            return r.rows.map((x) => ({
              userId: x.user_id,
              name: x.name,
              email: x.email,
              isOwner: x.role === "owner",
            }));
          },
          async appendAudit(entry) {
            await c.query(
              `insert into organization_audit_log (partner_id, enterprise_id, organization_id, actor_id, action, target_type,
                                                   target_id, data)
               values ($1, $2, $3, wwa_ctx_uuid('user_id'), $4, $5, $6, $7)`,
              [
                org.partner_id,
                org.enterprise_id,
                organizationId,
                entry.action,
                entry.targetType,
                entry.targetId,
                JSON.stringify(entry.data ?? {}),
              ],
            );
          },
        };
        return work(tx);
      });
    },

    inTenant<A>(ctx: TenantContext, work: (tx: TenantTx) => Promise<A>): Promise<A> {
      const settings = {
        user_id: ctx.userId,
        organization_id: ctx.organizationId,
        workspace_id: ctx.workspaceId,
        environment: ctx.environment,
      };
      // Filtro na aplicação além do RLS (defesa em profundidade, FR-006).
      const scope = "organization_id = $1 and workspace_id = $2 and environment = $3";
      const scopeArgs = [ctx.organizationId, ctx.workspaceId, ctx.environment];
      return transaction(settings, (c) =>
        work({
          async listProxyProfiles() {
            const r = await c.query<ProxyRow>(
              `select ${PROXY_COLUMNS} from proxy_profiles where ${scope} order by name, id`,
              scopeArgs,
            );
            return r.rows.map(toProxy);
          },
          async getProxyProfile(id) {
            const r = await c.query<ProxyRow>(
              `select ${PROXY_COLUMNS} from proxy_profiles where ${scope} and id = $4`,
              [...scopeArgs, id],
            );
            return withSecret(r.rows[0]);
          },
          async getDefaultProxyProfile() {
            const r = await c.query<ProxyRow>(
              `select ${PROXY_COLUMNS} from proxy_profiles where ${scope} and is_default`,
              scopeArgs,
            );
            return withSecret(r.rows[0]);
          },
          async insertProxyProfile(input) {
            if (input.isDefault) {
              await c.query(
                `update proxy_profiles set is_default = false, updated_at = now() where ${scope} and is_default`,
                scopeArgs,
              );
            }
            await c.query("savepoint proxy_insert");
            try {
              const r = await c.query<ProxyRow>(
                `insert into proxy_profiles (partner_id, enterprise_id, organization_id, workspace_id, environment,
                                             name, kind, host, port, credentials_sealed, is_default, created_by)
                 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning ${PROXY_COLUMNS}`,
                [
                  ctx.partnerId,
                  ctx.enterpriseId,
                  ctx.organizationId,
                  ctx.workspaceId,
                  ctx.environment,
                  input.name,
                  input.kind,
                  input.host,
                  input.port,
                  input.credentialsSealed,
                  input.isDefault,
                  ctx.userId,
                ],
              );
              const row = r.rows[0];
              if (row === undefined) throw new Error("insert sem retorno");
              return toProxy(row);
            } catch (error) {
              await c.query("rollback to savepoint proxy_insert");
              const pgError = error as { code?: string; constraint?: string };
              if (
                pgError.code === "23505" &&
                pgError.constraint === "proxy_profiles_workspace_id_environment_name_key"
              ) {
                throw new ProxyNameTaken();
              }
              throw error;
            }
          },
          async deleteProxyProfile(id) {
            const r = await c.query(`delete from proxy_profiles where ${scope} and id = $4`, [...scopeArgs, id]);
            return r.rowCount === 1;
          },
          async listNotes(limit) {
            const r = await c.query<NoteRow>(
              `select ${NOTE_COLUMNS} from notes where ${scope} order by created_at desc, id limit $4`,
              [...scopeArgs, limit],
            );
            return r.rows.map(toNote);
          },
          async insertNote(input) {
            const r = await c.query<NoteRow>(
              `insert into notes (partner_id, enterprise_id, organization_id, workspace_id, environment, title, body, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8) returning ${NOTE_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.title,
                input.body,
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toNote(row);
          },
          async updateNote(id, patch) {
            const r = await c.query<NoteRow>(
              `update notes set title = coalesce($5, title), body = coalesce($6, body), updated_at = now()
                where ${scope} and id = $4 returning ${NOTE_COLUMNS}`,
              [...scopeArgs, id, patch.title ?? null, patch.body ?? null],
            );
            const row = r.rows[0];
            return row === undefined ? null : toNote(row);
          },
          async deleteNote(id) {
            const r = await c.query(`delete from notes where ${scope} and id = $4`, [...scopeArgs, id]);
            return r.rowCount === 1;
          },
          async appendAudit(entry) {
            await c.query(
              `insert into audit_log (partner_id, enterprise_id, organization_id, workspace_id, environment,
                                      actor_id, actor_kind, action, target_type, target_id, data)
               values ($1, $2, $3, $4, $5, $6, 'person', $7, $8, $9, $10)`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                ctx.userId,
                entry.action,
                entry.targetType,
                entry.targetId,
                JSON.stringify(entry.data ?? {}),
              ],
            );
          },
          async listAudit(limit) {
            const r = await c.query<AuditRow>(
              `select id, actor_id, actor_kind, action, target_type, target_id, at, environment
                 from audit_log where ${scope} order by at desc, id limit $4`,
              [...scopeArgs, limit],
            );
            return r.rows.map(toAudit);
          },
        }),
      );
    },
  };

  /** Identidade de desenvolvimento: a pessoa existe? (o RLS de users só mostra a própria linha) */
  const devIdentities: IdentityResolver = {
    resolve(headers) {
      const hint = headers.get(devUserHeader) ?? undefined;
      if (hint === undefined || !UUID.test(hint)) return Promise.resolve(null);
      return transaction({ user_id: hint }, async (c): Promise<Identity | null> => {
        const found = (await c.query("select 1 from users where id = $1", [hint])).rowCount === 1;
        return found ? { userId: hint, via: "dev" } : null;
      });
    },
  };

  return { store, devIdentities, close: () => pool.end() };
}

export interface DevIdentity {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly organizations: string[];
}

/** Lista pessoas e organizações para o seletor "Entrar como" (só fora de produção; lida com o papel dono). */
export async function listDevIdentities(ownerConnectionString: string): Promise<DevIdentity[]> {
  const client = new pg.Client({ connectionString: ownerConnectionString });
  await client.connect();
  try {
    const r = await client.query<{ id: string; name: string; email: string; organizations: string[] }>(
      `select u.id, u.name, u.email,
              coalesce(array_agg(o.name order by o.name) filter (where o.id is not null), '{}') as organizations
         from users u
         left join organization_members m on m.user_id = u.id
         left join organizations o on o.id = m.organization_id
        group by u.id order by u.name`,
    );
    return r.rows;
  } finally {
    await client.end();
  }
}
