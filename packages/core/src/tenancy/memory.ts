import type { Permission, RoleRef } from "../authz/catalog.ts";
import type { Grants } from "../authz/evaluate.ts";
import { AccessNameTaken, type AccessTx, type Assignment, type CustomRole, type JobFunction } from "../authz/types.ts";
import { ProxyNameTaken, type ProxyProfileRecord } from "../web/types.ts";
import type {
  AuditRecord,
  NoteRecord,
  Reach,
  TenancyStore,
  TenantContext,
  TenantTx,
  WorkspacePlacement,
} from "./types.ts";

export interface MemorySeed {
  readonly users: readonly { id: string; name: string; email: string; twoFactorEnabled?: boolean }[];
  readonly enterprises: readonly { id: string; partnerId: string; name: string }[];
  readonly organizations: readonly {
    id: string;
    enterpriseId: string;
    name: string;
    members: readonly string[];
    owners?: readonly string[];
    requireTwoFactor?: boolean;
  }[];
  readonly workspaces: readonly {
    id: string;
    organizationId: string;
    name: string;
    slug: string;
    archived?: boolean;
  }[];
}

interface StoredNote extends NoteRecord {
  readonly organizationId: string;
  readonly workspaceId: string;
}

interface StoredProxy extends ProxyProfileRecord {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly environment: string;
  readonly credentialsSealed: string | null;
}

interface StoredAudit extends AuditRecord {
  readonly organizationId: string;
  readonly workspaceId: string;
}

/**
 * TenancyStore em memória com as mesmas regras do banco (membresia, organização, workspace e ambiente), para testes do core e da
 * API sem Postgres. Não é usado em produção.
 */
export function createMemoryTenancyStore(seed: MemorySeed, now: () => Date = () => new Date()): TenancyStore {
  const notes: StoredNote[] = [];
  const requireTwoFactor = new Map(seed.organizations.map((o) => [o.id, o.requireTwoFactor === true]));
  const orgAudit: { organizationId: string; action: string; actorId: string }[] = [];
  const twoFactorOf = (userId: string) => seed.users.find((u) => u.id === userId)?.twoFactorEnabled === true;
  const audit: StoredAudit[] = [];
  const proxies: StoredProxy[] = [];
  let seq = 0;
  const nextId = () => {
    seq += 1;
    return `00000000-0000-4000-9000-${seq.toString(16).padStart(12, "0")}`;
  };
  const isMember = (userId: string, organizationId: string) =>
    seed.organizations.some((o) => o.id === organizationId && o.members.includes(userId));
  const inScope = (ctx: TenantContext) => (row: { organizationId: string; workspaceId: string; environment: string }) =>
    row.organizationId === ctx.organizationId &&
    row.workspaceId === ctx.workspaceId &&
    row.environment === ctx.environment &&
    isMember(ctx.userId, row.organizationId);

  const roles: (CustomRole & { organizationId: string })[] = [];
  const functions: (JobFunction & { organizationId: string })[] = [];
  const assignments: (Assignment & { organizationId: string })[] = [];
  const orgOf = (id: string) => seed.organizations.find((o) => o.id === id);
  const isMemberOf = (userId: string, organizationId: string) =>
    orgOf(organizationId)?.members.includes(userId) === true;

  return {
    async grants(userId, organizationId): Promise<Grants> {
      const org = orgOf(organizationId);
      const isMember = org?.members.includes(userId) === true;
      const customRoles: Record<string, readonly Permission[]> = {};
      for (const r of roles.filter((x) => x.organizationId === organizationId)) customRoles[r.id] = r.permissions;
      return {
        isMember,
        isOwner: isMember && (org?.owners ?? []).includes(userId),
        customRoles,
        assignments: assignments
          .filter((a) => a.organizationId === organizationId && a.userId === userId)
          .map((a) => ({ scope: a.scope, roles: functions.find((f) => f.id === a.functionId)?.roles ?? [] })),
      };
    },
    async inOrganization(userId, organizationId, work) {
      if (!isMemberOf(userId, organizationId)) return null;
      const here = <T extends { organizationId: string }>(x: T) => x.organizationId === organizationId;
      const strip = <T extends { organizationId: string }>({ organizationId: _o, ...rest }: T) => rest;
      const tx: AccessTx = {
        async listRoles() {
          return roles.filter(here).map(strip);
        },
        async createRole(input) {
          if (roles.some((r) => here(r) && r.name === input.name)) throw new AccessNameTaken();
          const role = { id: nextId(), name: input.name, permissions: [...input.permissions], organizationId };
          roles.push(role);
          return strip(role);
        },
        async deleteRole(id) {
          const index = roles.findIndex((r) => here(r) && r.id === id);
          if (index < 0) return "not_found";
          if (functions.some((f) => here(f) && f.roles.includes(id))) return "in_use";
          roles.splice(index, 1);
          return "ok";
        },
        async listFunctions() {
          return functions.filter(here).map(strip);
        },
        async createFunction(input) {
          if (functions.some((f) => here(f) && f.name === input.name)) throw new AccessNameTaken();
          const custom = input.roles.filter((r) => !r.startsWith("system:"));
          if (!custom.every((id) => roles.some((r) => here(r) && r.id === id))) return null;
          const fn = { id: nextId(), name: input.name, roles: [...input.roles] as RoleRef[], organizationId };
          functions.push(fn);
          return strip(fn);
        },
        async deleteFunction(id) {
          const index = functions.findIndex((f) => here(f) && f.id === id);
          if (index < 0) return false;
          functions.splice(index, 1);
          for (let i = assignments.length - 1; i >= 0; i -= 1)
            if (assignments[i]?.functionId === id) assignments.splice(i, 1);
          return true;
        },
        async listAssignments() {
          return assignments.filter(here).map(strip);
        },
        async assign(input) {
          if (!isMemberOf(input.userId, organizationId)) return "not_member";
          if (!functions.some((f) => here(f) && f.id === input.functionId)) return "not_found";
          if (input.scope.type === "workspace") {
            const ws = input.scope.workspaceId;
            if (!seed.workspaces.some((w) => w.id === ws && w.organizationId === organizationId)) return "not_found";
          }
          const a = { id: nextId(), ...input, createdAt: now(), organizationId };
          assignments.push(a);
          return strip(a);
        },
        async unassign(id) {
          const index = assignments.findIndex((a) => here(a) && a.id === id);
          if (index < 0) return false;
          assignments.splice(index, 1);
          return true;
        },
        async listMembers() {
          const org = orgOf(organizationId);
          return (org?.members ?? []).map((id) => {
            const u = seed.users.find((x) => x.id === id);
            return {
              userId: id,
              name: u?.name ?? "",
              email: u?.email ?? "",
              isOwner: (org?.owners ?? []).includes(id),
            };
          });
        },
        async appendAudit(entry) {
          orgAudit.push({ organizationId, actorId: userId, action: entry.action });
        },
      };
      return work(tx);
    },
    async reach(userId): Promise<Reach | null> {
      const user = seed.users.find((u) => u.id === userId);
      if (user === undefined) return null;
      const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");
      const organizations = [...seed.organizations]
        .filter((o) => o.members.includes(userId))
        .sort(byName)
        .map((o) => {
          const enterprise = seed.enterprises.find((e) => e.id === o.enterpriseId);
          return {
            id: o.id,
            name: o.name,
            role: (o.owners ?? []).includes(userId) ? ("owner" as const) : ("member" as const),
            requireTwoFactor: requireTwoFactor.get(o.id) === true,
            enterprise: { id: o.enterpriseId, name: enterprise?.name ?? "" },
            workspaces: seed.workspaces
              .filter((w) => w.organizationId === o.id && w.archived !== true)
              .sort(byName)
              .map((w) => ({ id: w.id, name: w.name, slug: w.slug })),
          };
        });
      return {
        user: { id: user.id, name: user.name, email: user.email, twoFactorEnabled: twoFactorOf(user.id) },
        organizations,
      };
    },
    async setRequireTwoFactor(userId, organizationId, required) {
      const organization = seed.organizations.find((o) => o.id === organizationId);
      if (organization === undefined || !organization.members.includes(userId)) return null;
      requireTwoFactor.set(organizationId, required);
      orgAudit.push({
        organizationId,
        actorId: userId,
        action: required ? "organization.two_factor_required" : "organization.two_factor_optional",
      });
      return "ok";
    },
    async placement(userId, workspaceId) {
      const workspace = seed.workspaces.find((w) => w.id === workspaceId && w.archived !== true);
      if (workspace === undefined || !isMember(userId, workspace.organizationId)) return null;
      const organization = seed.organizations.find((o) => o.id === workspace.organizationId);
      const enterprise = seed.enterprises.find((e) => e.id === organization?.enterpriseId);
      if (organization === undefined || enterprise === undefined) return null;
      const placement: WorkspacePlacement = {
        partnerId: enterprise.partnerId,
        enterpriseId: enterprise.id,
        organizationId: organization.id,
        workspaceId: workspace.id,
      };
      return {
        ...placement,
        requireTwoFactor: requireTwoFactor.get(organization.id) === true,
        twoFactorEnabled: twoFactorOf(userId),
      };
    },
    async inTenant(ctx, work) {
      const scoped = inScope(ctx);
      const pendingNotes = notes.map((n) => ({ ...n }));
      const pendingAudit = [...audit];
      const pendingProxies = proxies.map((p) => ({ ...p }));
      const publicProxy = ({ organizationId, workspaceId, environment, credentialsSealed, ...profile }: StoredProxy) =>
        profile as ProxyProfileRecord;
      const withSecret = (p: StoredProxy | undefined) =>
        p === undefined ? null : { profile: publicProxy(p), credentialsSealed: p.credentialsSealed };
      const tx: TenantTx = {
        async listProxyProfiles() {
          return pendingProxies
            .filter(scoped)
            .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
            .map(publicProxy);
        },
        async getProxyProfile(id) {
          return withSecret(pendingProxies.find((p) => p.id === id && scoped(p)));
        },
        async getDefaultProxyProfile() {
          return withSecret(pendingProxies.find((p) => p.isDefault && scoped(p)));
        },
        async insertProxyProfile(input) {
          if (pendingProxies.some((p) => scoped(p) && p.name === input.name)) throw new ProxyNameTaken();
          if (input.isDefault) {
            for (const [i, p] of pendingProxies.entries())
              if (scoped(p)) pendingProxies[i] = { ...p, isDefault: false };
          }
          const stored: StoredProxy = {
            id: nextId(),
            name: input.name,
            kind: input.kind,
            host: input.host,
            port: input.port,
            hasCredentials: input.credentialsSealed !== null,
            isDefault: input.isDefault,
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
            credentialsSealed: input.credentialsSealed,
          };
          pendingProxies.push(stored);
          return publicProxy(stored);
        },
        async deleteProxyProfile(id) {
          const index = pendingProxies.findIndex((p) => p.id === id && scoped(p));
          if (index < 0) return false;
          pendingProxies.splice(index, 1);
          return true;
        },
        async listNotes(limit) {
          return pendingNotes
            .map((note, order) => ({ note, order }))
            .filter(({ note }) => scoped(note))
            .sort((a, b) => b.note.createdAt.getTime() - a.note.createdAt.getTime() || b.order - a.order)
            .map(({ note }) => note)
            .slice(0, limit);
        },
        async insertNote(input) {
          const at = now();
          const note: StoredNote = {
            id: nextId(),
            ...input,
            environment: ctx.environment,
            createdBy: ctx.userId,
            createdAt: at,
            updatedAt: at,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
          };
          pendingNotes.push(note);
          return note;
        },
        async updateNote(id, patch) {
          const index = pendingNotes.findIndex((n) => n.id === id && scoped(n));
          const current = pendingNotes[index];
          if (current === undefined) return null;
          const updated = { ...current, ...patch, updatedAt: now() };
          pendingNotes[index] = updated;
          return updated;
        },
        async deleteNote(id) {
          const index = pendingNotes.findIndex((n) => n.id === id && scoped(n));
          if (index < 0) return false;
          pendingNotes.splice(index, 1);
          return true;
        },
        async appendAudit(entry) {
          pendingAudit.push({
            id: nextId(),
            actorId: ctx.userId,
            actorKind: "person",
            action: entry.action,
            targetType: entry.targetType,
            targetId: entry.targetId,
            at: now(),
            environment: ctx.environment,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
          });
        },
        async listAudit(limit) {
          // mais recentes primeiro; no mesmo instante, a inserção mais nova vem antes
          return pendingAudit
            .map((entry, order) => ({ entry, order }))
            .filter(({ entry }) => scoped(entry))
            .sort((a, b) => b.entry.at.getTime() - a.entry.at.getTime() || b.order - a.order)
            .map(({ entry }) => entry)
            .slice(0, limit);
        },
      };
      const result = await work(tx);
      notes.splice(0, notes.length, ...pendingNotes);
      audit.splice(0, audit.length, ...pendingAudit);
      proxies.splice(0, proxies.length, ...pendingProxies);
      return result;
    },
  };
}
