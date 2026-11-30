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

  return {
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
      if (!(organization.owners ?? []).includes(userId)) return "forbidden";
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
