import { sha256Hex } from "../apikeys/programs.ts";
import type { ArtifactComment, ArtifactKind, ArtifactRecord, ArtifactVersion } from "../artifacts/types.ts";
import type { Permission, RoleRef } from "../authz/catalog.ts";
import type { Grants } from "../authz/evaluate.ts";
import { AccessNameTaken, type AccessTx, type Assignment, type CustomRole, type JobFunction } from "../authz/types.ts";
import { DEFAULT_PLANS, FREE_CYCLE_MS } from "../billing/plans.ts";
import { type BillingAccount, type BillingTx, type LedgerEntry, RATES } from "../billing/types.ts";
import { curationTask } from "../brain/curation.ts";
import { createMemoryBrain } from "../brain/memory.ts";
import { createMemorySignals } from "../brain/signals-memory.ts";
import { nameKey } from "../brain/text.ts";
import { createMemoryClients } from "../clients/memory.ts";
import { createMemoryConduct } from "../conduct/memory.ts";
import type {
  Department,
  DirectoryMember,
  DirectoryTx,
  Team,
  TeamMembership,
  VisibilityRule,
} from "../directory/types.ts";
import type { GalleryInstallationRecord, GalleryItemRecord } from "../gallery/types.ts";
import {
  type AgentRecord,
  type ApprovalRecord,
  type ConversationRecord,
  type CrossReview,
  type JournalEvent,
  LeaseLost,
  type QueuedMessageRecord,
  type RunDetail,
  type RunPurpose,
  type RunRecord,
  type TurnUsage,
} from "../harness/types.ts";
import type { FileMeta, FileRecord, ModelUsageRow, RoiBaseline, RoutineRecord } from "../insights/types.ts";
import {
  ENTITY_KINDS,
  type EntityKind,
  type MapEntity,
  type MapFact,
  type MapLink,
  type MapReceipt,
} from "../map/types.ts";
import type { McpConnectionRecord, McpToolRecord } from "../mcp/types.ts";
import type { MiniAppData, MiniAppRecord, MiniAppVersion, Publication } from "../miniapps/types.ts";
import type { ModelConnectionRecord } from "../models/types.ts";
import type { OrganizationProfile } from "../onboarding/types.ts";
import type { AgentDefaults, MemoryRecord } from "../settings/types.ts";
import type { SkillRecord } from "../skills/types.ts";
import type { ImpersonationView, StaffAuditEntry, StaffRole } from "../staff/types.ts";
import { accessOf } from "../tables/programs.ts";
import type { OrgTableRecord, OrgTableRow } from "../tables/types.ts";
import type { TaskRequest } from "../tasks/types.ts";
import { ProxyNameTaken, type ProxyProfileRecord } from "../web/types.ts";
import type { ClaimedDelivery, WebhookDeliveryRecord, WebhookEndpointRecord } from "../webhooks/types.ts";
import { createMemoryWorkflows } from "../workflows/memory.ts";
import type {
  ApiKeyRecord,
  AuditRecord,
  EnvironmentName,
  NoteRecord,
  Reach,
  TenancyStore,
  TenantContext,
  TenantTx,
  WorkspacePlacement,
} from "./types.ts";

export interface MemorySeed {
  /** Catálogo da Galeria (spec 137), da plataforma. */
  readonly gallery?: readonly GalleryItemRecord[];
  /** Staff da plataforma (spec 008). */
  readonly staff?: readonly { userId: string; role: StaffRole }[];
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
  readonly data?: unknown;
}

interface StoredTable extends OrgTableRecord {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly environment: string;
}
interface StoredRow extends OrgTableRow {
  readonly tableId: string;
  readonly deleted: boolean;
}

/**
 * TenancyStore em memória com as mesmas regras do banco (membresia, organização, workspace e ambiente), para testes do core e da
 * API sem Postgres. Não é usado em produção.
 */
const toTable = (t: OrgTableRecord): OrgTableRecord => ({
  id: t.id,
  name: t.name,
  columns: t.columns,
  ownerUserId: t.ownerUserId,
  createdAt: t.createdAt,
  grants: t.grants,
});
const toRow = (r: OrgTableRow): OrgTableRow => ({
  id: r.id,
  data: r.data,
  version: r.version,
  createdByKind: r.createdByKind,
  createdBy: r.createdBy,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

const toMemory = (m: MemoryRecord): MemoryRecord => ({
  id: m.id,
  agentId: m.agentId,
  content: m.content,
  source: m.source,
  pinned: m.pinned,
  createdBy: m.createdBy,
  createdAt: m.createdAt,
  updatedAt: m.updatedAt,
});

const toRunRecord = (r: RunRecord): RunRecord => ({
  id: r.id,
  agentId: r.agentId,
  input: r.input,
  status: r.status,
  output: r.output,
  error: r.error,
  claims: r.claims,
  budgetMicros: r.budgetMicros,
  spentMicros: r.spentMicros,
  escalation: r.escalation,
  doneWhen: r.doneWhen,
  closing: r.closing,
  evidence: r.evidence,
  review: r.review,
  conversationId: r.conversationId,
  parentRunId: r.parentRunId,
  requesterChain: r.requesterChain,
  routineId: r.routineId,
  createdAt: r.createdAt,
  finishedAt: r.finishedAt,
});

export function createMemoryTenancyStore(seedInput: MemorySeed, now: () => Date = () => new Date()): TenancyStore {
  // Cópia: desligar uma pessoa (spec 129) muda a lista de membros sem vazar para outro store criado com a mesma semente.
  const seed = structuredClone(seedInput) as MemorySeed;
  const notes: StoredNote[] = [];
  const requireTwoFactor = new Map(seed.organizations.map((o) => [o.id, o.requireTwoFactor === true]));
  const orgAudit: { organizationId: string; action: string; actorId: string }[] = [];
  /** Perfil do onboarding (spec 105) por organização. */
  const orgProfiles = new Map<string, Omit<OrganizationProfile, "name">>();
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

  // Diretório (spec 133): uma linha por pessoa de cada organização, departamentos, times e participações.
  type InOrg<T> = T & { organizationId: string };
  const members: InOrg<DirectoryMember>[] = seed.organizations.flatMap((o) =>
    o.members.map((userId) => {
      const u = seed.users.find((x) => x.id === userId);
      return {
        id: nextId(),
        kind: "person" as const,
        userId,
        name: u?.name ?? "",
        email: u?.email ?? null,
        title: null,
        responsibleUserId: null,
        organizationId: o.id,
      };
    }),
  );
  const departments: InOrg<Department>[] = [];
  const teams: InOrg<Team>[] = [];
  const teamMemberships: InOrg<TeamMembership>[] = [];
  const visibilityRules = new Map<string, VisibilityRule>();
  const memberOf = (userId: string, organizationId: string) =>
    members.find((m) => m.userId === userId && m.organizationId === organizationId);
  const teamsOf = (memberId: string) => teamMemberships.filter((t) => t.memberId === memberId).map((t) => t.teamId);
  /** A régua do banco (`wwa_sees_author`), em memória. */
  const seesAuthor = (ctx: TenantContext, author: string) => {
    if (author === ctx.userId || ctx.seesAll === true) return true;
    if (visibilityRules.get(ctx.organizationId) === "open") return true;
    const me = memberOf(ctx.userId, ctx.organizationId);
    const them = memberOf(author, ctx.organizationId);
    if (me === undefined || them === undefined) return false;
    const theirTeams = new Set(teamsOf(them.id));
    if (teamsOf(me.id).some((t) => theirTeams.has(t))) return true;
    const led = new Set(departments.filter((d) => d.leadMemberId === me.id).map((d) => d.id));
    for (let grew = true; grew; ) {
      grew = false;
      for (const d of departments) {
        if (d.parentId !== null && led.has(d.parentId) && !led.has(d.id)) {
          led.add(d.id);
          grew = true;
        }
      }
    }
    return teams.some((t) => led.has(t.departmentId) && theirTeams.has(t.id));
  };

  // Cobrança (spec 005): conta por organização criada na primeira leitura, ledger só de inserção.
  const accounts = new Map<string, BillingAccount & { subscriptionId: string | null }>();
  const ledger: (LedgerEntry & { organizationId: string; cycleStart: number; reference: string })[] = [];
  const planOf = (key: string) => DEFAULT_PLANS.find((p) => p.key === key) ?? DEFAULT_PLANS[0];
  const balanceOf = (organizationId: string, cycleStart: Date) =>
    ledger
      .filter((e) => e.organizationId === organizationId && e.cycleStart === cycleStart.getTime())
      .reduce((sum, e) => sum + e.amount, 0);
  const post = (
    organizationId: string,
    cycleStart: Date,
    entry: { kind: LedgerEntry["kind"]; amount: number; reason: string; reference: string; actorId: string | null },
  ) => {
    if (ledger.some((e) => e.organizationId === organizationId && e.reference === entry.reference)) return false;
    ledger.push({ id: nextId(), createdAt: now(), organizationId, cycleStart: cycleStart.getTime(), ...entry });
    return true;
  };
  /** Garante a conta (titular: uma dona) e vira o ciclo vencido do Free, expirando o saldo e concedendo o novo. */
  const accountOf = (organizationId: string) => {
    let account = accounts.get(organizationId);
    if (account === undefined) {
      const org = seed.organizations.find((o) => o.id === organizationId);
      const holder = org?.owners?.[0] ?? org?.members[0] ?? "";
      const start = now();
      account = {
        organizationId,
        planKey: "free",
        holderUserId: holder,
        status: "active",
        provider: null,
        cycleStart: start,
        cycleEnd: new Date(start.getTime() + FREE_CYCLE_MS),
        subscriptionId: null,
      };
      accounts.set(organizationId, account);
      post(organizationId, start, {
        kind: "grant",
        amount: planOf("free")?.creditsPerCycle ?? 0,
        reason: "plan.free",
        reference: `cycle:${start.toISOString()}`,
        actorId: null,
      });
    }
    while (account.planKey === "free" && now().getTime() >= account.cycleEnd.getTime()) {
      const left = balanceOf(organizationId, account.cycleStart);
      if (left > 0) {
        post(organizationId, account.cycleStart, {
          kind: "expire",
          amount: -left,
          reason: "cycle.expired",
          reference: `expire:${account.cycleStart.toISOString()}`,
          actorId: null,
        });
      }
      const start: Date = account.cycleEnd;
      account = { ...account, cycleStart: start, cycleEnd: new Date(start.getTime() + FREE_CYCLE_MS) };
      accounts.set(organizationId, account);
      post(organizationId, start, {
        kind: "grant",
        amount: planOf("free")?.creditsPerCycle ?? 0,
        reason: "plan.free",
        reference: `cycle:${start.toISOString()}`,
        actorId: null,
      });
    }
    return account;
  };

  // Clientes MCP (spec 116).
  const clients = createMemoryClients({ now, nextId, isMember: (u, o) => isMemberOf(u, o) });

  // Chaves de API e idempotência (spec 007).
  const apiKeys: (ApiKeyRecord & { secretHash: string; organizationId: string; workspaceId: string })[] = [];
  const idempotency = new Map<string, { requestHash: string; status: number | null; body: unknown }>();

  // Webhooks de saída (spec 007): endpoints, entregas e a fila do despachante, com a mesma espera crescente do banco.
  type Scoped = { organizationId: string; workspaceId: string; environment: string };
  const endpoints: (WebhookEndpointRecord & Scoped & { secretSealed: string })[] = [];
  const deliveries: (WebhookDeliveryRecord & Scoped & { payload: unknown; nextAttemptAt: number })[] = [];
  const BACKOFF_MS = [60, 300, 1800, 7200, 43200, 43200].map((s) => s * 1000);

  // Backoffice (spec 008): impersonações e auditoria do staff.
  const impersonations: { id: string; organizationId: string; staffUserId: string; reason: string; expiresAt: Date }[] =
    [];
  const staffLog: StaffAuditEntry[] = [];
  const staffRoleOf = (userId: string) => seed.staff?.find((x) => x.userId === userId)?.role ?? null;
  const activeAccess = (organizationId: string) =>
    impersonations
      .filter((i) => i.organizationId === organizationId && i.expiresAt.getTime() > now().getTime())
      .sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime())[0];

  // Agentes e execuções duráveis (spec 010), com aluguel e fencing como no banco.
  type RunScope = { organizationId: string; workspaceId: string; environment: string };
  const agents: (AgentRecord & RunScope)[] = [];
  // Tabelas da organização (spec 151).
  const orgTables: StoredTable[] = [];
  const tableRows: StoredRow[] = [];
  const rowVersions: { rowId: string; version: number; data: unknown; deleted: boolean }[] = [];
  // Mini apps (specs 122 e 123).
  type StoredApp = MiniAppRecord & RunScope & { deleted: boolean };
  const miniApps: StoredApp[] = [];
  const miniAppVersions: (MiniAppVersion & { appId: string })[] = [];
  const miniAppData: (MiniAppData & { appId: string })[] = [];
  const publications: (Publication & RunScope)[] = [];
  const toMiniApp = ({
    organizationId: _o,
    workspaceId: _w,
    environment: _e,
    deleted: _d,
    ...a
  }: StoredApp): MiniAppRecord => a;
  const toPublication = ({ organizationId: _o, workspaceId: _w, environment: _e, ...p }: Publication & RunScope) => p;
  const sameCaps = (a: readonly string[], b: readonly string[]) => [...a].sort().join(",") === [...b].sort().join(",");
  const livePublication = (token: string) =>
    publications.find((p) => p.token === token && p.status === "active" && p.expiresAt.getTime() > now().getTime());
  // Artefatos de tipo (spec 121).
  const artifacts: (ArtifactRecord & RunScope & { deleted: boolean })[] = [];
  const artifactVersions: (ArtifactVersion & { artifactId: string })[] = [];
  const artifactComments: (ArtifactComment & { artifactId: string })[] = [];
  const toArtifact = ({
    organizationId: _o,
    workspaceId: _w,
    environment: _e,
    deleted: _d,
    ...a
  }: (typeof artifacts)[number]) => a;
  // Skills (specs 148 e 149).
  const skills: (SkillRecord & RunScope & { deleted: boolean; createdBy: string })[] = [];
  const agentSkills: { agentId: string; skillId: string; enabled: boolean }[] = [];
  const skillsText = (agentId: string) =>
    skills
      .filter(
        (s) =>
          !s.deleted &&
          s.status === "ready" &&
          agentSkills.some((k) => k.agentId === agentId && k.skillId === s.id && k.enabled),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => `\n\n## Skill: ${s.name}\n${s.instructions}`)
      .join("");
  // Painéis, agenda e biblioteca (specs 141, 142 e 143).
  const baselines = new Map<string, RoiBaseline>();
  const taskRequests = new Map<string, TaskRequest>();
  const routines: (RoutineRecord & RunScope & { deleted: boolean })[] = [];
  const files: (FileRecord & RunScope & { deleted: boolean })[] = [];
  const toRoutine = ({
    organizationId: _o,
    workspaceId: _w,
    environment: _e,
    deleted: _d,
    ...r
  }: (typeof routines)[number]) => r;
  const toFileMeta = ({
    organizationId: _o,
    workspaceId: _w,
    environment: _e,
    deleted: _d,
    content: _c,
    ...f
  }: (typeof files)[number]): FileMeta => f;
  // Mapa Vivo (spec 100).
  const mapEntities: (MapEntity & RunScope)[] = [];
  const mapFacts: (MapFact & RunScope)[] = [];
  const mapLinks: (MapLink & RunScope)[] = [];
  const KINDS: readonly string[] = ENTITY_KINDS;
  const upsertEntity = (scope: RunScope, kind: EntityKind, name: string) => {
    const found = mapEntities.find(
      (e) =>
        e.workspaceId === scope.workspaceId &&
        e.environment === scope.environment &&
        e.kind === kind &&
        nameKey(e.name) === nameKey(name),
    );
    if (found !== undefined) return found;
    const entity = { id: nextId(), kind, name, createdAt: now(), ...scope };
    mapEntities.push(entity);
    return entity;
  };
  const stripScope = <T extends RunScope>({ organizationId: _o, workspaceId: _w, environment: _e, ...rest }: T) => rest;
  // Padrões dos agentes e memória (spec 147).
  const agentDefaults = new Map<string, AgentDefaults>();
  const memories: (MemoryRecord & RunScope & { deleted: boolean })[] = [];
  const scopeKey = (s: { organizationId: string; workspaceId: string; environment: string }) =>
    `${s.organizationId}|${s.workspaceId}|${s.environment}`;
  const COLUMN_OK = (type: string, v: unknown) =>
    type === "number" ? typeof v === "number" : type === "boolean" ? typeof v === "boolean" : typeof v === "string";
  const responsibleOf = (agent: { memberId: string | null } | undefined) =>
    members.find((m) => m.id === agent?.memberId)?.responsibleUserId ?? null;
  /** `pessoa|execução` (spec 135). */
  const attentionSeen = new Set<string>();
  const runs: (RunRecord &
    RunScope & {
      purpose: RunPurpose;
      maxSteps: number;
      token: number;
      leaseUntil: number;
      cancelRequested: boolean;
      createdBy: string;
      parentCallId: string | null;
      parentPart: number | null;
      waitingTeam: boolean;
    })[] = [];
  const runEvents: { runId: string; seq: number; kind: string; data: unknown; at: Date }[] = [];
  const approvals: (ApprovalRecord & RunScope)[] = [];
  const conversations: (ConversationRecord & RunScope)[] = [];
  const mcpConnections: (McpConnectionRecord & RunScope)[] = [];
  const modelConnections: (ModelConnectionRecord & RunScope)[] = [];
  const agentConnections: { agentId: string; connectionId: string }[] = [];
  const installations: (GalleryInstallationRecord & RunScope)[] = [];
  const mcpTools: (McpToolRecord & RunScope)[] = [];
  const unscope = <T extends RunScope>({ organizationId: _o, workspaceId: _w, environment: _e, ...rest }: T) => rest;
  const queue: (QueuedMessageRecord & RunScope)[] = [];
  const FINAL = ["completed", "failed", "canceled", "escalated"];
  const ACTIVE = ["queued", "running", "awaiting_approval"];
  const runningCount = (pred: (r: (typeof runs)[number]) => boolean) =>
    runs.filter((x) => pred(x) && x.status === "running" && x.leaseUntil >= now().getTime()).length;
  const newRun = (input: {
    scope: RunScope;
    agentId: string;
    input: string;
    createdBy: string;
    conversationId: string | null;
    parentRunId: string | null;
    requesterChain: readonly { kind: "person" | "agent"; id: string }[];
    budgetMicros: number | null;
    doneWhen: { tool: string; contains: string } | null;
    routineId?: string | null;
    purpose?: RunPurpose;
    parentCallId?: string;
    parentPart?: number;
  }) => {
    const run = {
      id: nextId(),
      agentId: input.agentId,
      input: input.input,
      status: "queued" as const,
      output: null,
      error: null,
      claims: 0,
      budgetMicros: input.budgetMicros,
      spentMicros: 0,
      escalation: null,
      doneWhen: input.doneWhen,
      closing: null,
      evidence: null,
      review: null,
      conversationId: input.conversationId,
      parentRunId: input.parentRunId,
      parentCallId: input.parentCallId ?? null,
      parentPart: input.parentPart ?? null,
      waitingTeam: false,
      requesterChain: input.requesterChain,
      routineId: input.routineId ?? null,
      createdAt: now(),
      finishedAt: null,
      maxSteps: 50,
      purpose: input.purpose ?? "task",
      token: 0,
      leaseUntil: 0,
      cancelRequested: false,
      createdBy: input.createdBy,
      ...input.scope,
    };
    runs.push(run);
    return run;
  };
  // Como o gatilho do banco: no fim do turno, direcionamento tardio volta ao começo da fila e a primeira da fila vira o próximo turno.
  const nextTurn = (runId: string) => {
    const r = runs[runBy(runId)];
    if (r === undefined || r.conversationId === null || !FINAL.includes(r.status)) return;
    // Com a conversa assumida por uma pessoa, o próximo turno não começa (spec 015).
    if (conversations.find((c) => c.id === r.conversationId)?.handledBy != null) return;
    if (runs.some((x) => x.conversationId === r.conversationId && x.id !== r.id && ACTIVE.includes(x.status))) return;
    const waiting = queue.filter((m) => m.conversationId === r.conversationId && m.status === "queued");
    const front = Math.min(1, ...waiting.map((m) => m.position)) - 1;
    for (const [i, m] of queue.entries()) {
      if (m.conversationId === r.conversationId && m.status === "steer_pending")
        queue[i] = { ...m, status: "queued", position: front };
    }
    const next = queue
      .filter((m) => m.conversationId === r.conversationId && m.status === "queued")
      .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime())[0];
    if (next === undefined) return;
    const child = newRun({
      scope: { organizationId: r.organizationId, workspaceId: r.workspaceId, environment: r.environment },
      agentId: r.agentId,
      input: next.body,
      createdBy: next.createdBy,
      conversationId: r.conversationId,
      parentRunId: null,
      requesterChain: [{ kind: "person", id: next.createdBy }],
      budgetMicros: null,
      doneWhen: null,
    });
    queue[queue.findIndex((m) => m.id === next.id)] = { ...next, status: "started", runId: child.id };
  };
  const pushEvent = (runId: string, kind: string, data: unknown) => {
    const seq = runEvents.filter((e) => e.runId === runId).length + 1;
    runEvents.push({ runId, seq, kind, data: JSON.parse(JSON.stringify(data ?? {})), at: now() });
    return seq;
  };
  /** O parecer sobre uma chamada, para o pedido de aprovação (spec 132). */
  const reviewOf = (runId: string, callId: string) =>
    (runEvents.findLast((e) => e.runId === runId && e.kind === "review" && (e.data as CrossReview).callId === callId)
      ?.data as CrossReview | undefined) ?? null;
  const runBy = (id: string) => runs.findIndex((r) => r.id === id);
  const cancelRun = (id: string) => {
    const index = runBy(id);
    const r = runs[index];
    if (r === undefined) return;
    runs[index] = {
      ...r,
      cancelRequested: true,
      ...(r.status === "queued" || r.status === "awaiting_approval"
        ? { status: "canceled" as const, finishedAt: now() }
        : {}),
    };
    nextTurn(id);
  };
  const holds = (id: string, token: number) => {
    const r = runs[runBy(id)];
    return r?.status === "running" && r.token === token && r.leaseUntil >= now().getTime();
  };
  const leaseState = (id: string, token: number): "ok" | "lost" | "canceled" => {
    const r = runs[runBy(id)];
    if (r === undefined) return "lost";
    if (r.cancelRequested) return "canceled";
    return holds(id, token) ? "ok" : "lost";
  };

  const holder = (id: string, token: number) => {
    const r = runs[runBy(id)];
    if (r === undefined || leaseState(id, token) !== "ok") throw new LeaseLost();
    return r;
  };
  /** As anotações do agente da execução, das marcadas para as mais recentes (spec 170). */
  const notesOf = (r: RunRecord & RunScope) =>
    memories
      .filter(
        (m) =>
          m.agentId === r.agentId && m.workspaceId === r.workspaceId && m.environment === r.environment && !m.deleted,
      )
      .reverse()
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.getTime() - a.updatedAt.getTime());
  /** O menor entre o acesso do agente (pelos times) e o de quem começou a cadeia (spec 170). */
  const runAccess = (r: RunRecord & RunScope, t: OrgTableRecord & RunScope): "read" | "write" | null => {
    if (t.workspaceId !== r.workspaceId || t.environment !== r.environment) return null;
    const asker = r.requesterChain[0];
    if (asker?.kind !== "person") return null;
    const person = memberOf(asker.id, r.organizationId);
    const bot = agents.find((a) => a.id === r.agentId)?.memberId ?? null;
    // O agente nunca é dono de tabela: só os times contam.
    const theirs = person === undefined ? null : accessOf(t, asker.id, teamsOf(person.id));
    const own = bot === null ? null : accessOf(t, "", teamsOf(bot));
    if (theirs === null || own === null) return null;
    return own === "write" && theirs !== "read" ? "write" : "read";
  };
  // Cérebro (spec 097): as páginas são as entidades do mapa.
  const brain = createMemoryBrain({
    now,
    nextId,
    entities: mapEntities,
    facts: mapFacts,
    links: mapLinks,
    upsertEntity,
    runStatus: (id) => runs[runBy(id)]?.status ?? "canceled",
    agentExists: (id) => agents.some((a) => a.id === id),
    holder,
    audit(scope, agentId, sourceId, data) {
      audit.push({
        id: nextId(),
        actorId: agentId,
        actorKind: "agent",
        action: "brain.written",
        targetType: "brain_source",
        targetId: sourceId,
        at: now(),
        organizationId: scope.organizationId,
        workspaceId: scope.workspaceId,
        environment: scope.environment as EnvironmentName,
        data,
      });
    },
  });

  // Sinais (spec 117): mexem nos fatos do mapa, nos recibos do Cérebro e nas skills.
  const signals = createMemorySignals({
    now,
    nextId,
    entities: mapEntities,
    facts: mapFacts,
    skills,
    proofs: brain.proofs,
    upsertEntity,
    runStatus: (id) => runs[runBy(id)]?.status ?? "canceled",
    holder,
    audit(scope, actor, action, signalId, data) {
      audit.push({
        id: nextId(),
        actorId: actor.id,
        actorKind: actor.kind,
        action,
        targetType: "knowledge_signal",
        targetId: signalId,
        at: now(),
        organizationId: scope.organizationId,
        workspaceId: scope.workspaceId,
        environment: scope.environment as EnvironmentName,
        data,
      });
    },
  });

  const conduct = createMemoryConduct(now);
  // Workflows (spec 139): cada passo é uma execução comum.
  const workflowSteps: { workflowRunId: string; stepId: string; runId: string }[] = [];
  const workflows = createMemoryWorkflows({
    now,
    nextId,
    agents,
    isMember: (userId, organizationId) =>
      seed.organizations.find((o) => o.id === organizationId)?.members.includes(userId) === true,
    steps: (id) =>
      workflowSteps
        .filter((s) => s.workflowRunId === id)
        .flatMap((s) => {
          const r = runs[runBy(s.runId)];
          return r === undefined
            ? []
            : [{ id: r.id, agentId: r.agentId, stepId: s.stepId, status: r.status, output: r.output }];
        }),
    startStep(run, stepId, agentId, input) {
      const made = newRun({
        scope: { organizationId: run.organizationId, workspaceId: run.workspaceId, environment: run.environment },
        agentId,
        input,
        createdBy: run.createdBy,
        conversationId: null,
        parentRunId: null,
        requesterChain: [{ kind: "person", id: run.createdBy }],
        budgetMicros: agents.find((a) => a.id === agentId)?.runBudgetMicros ?? null,
        doneWhen: null,
      });
      workflowSteps.push({ workflowRunId: run.id, stepId, runId: made.id });
    },
    cancelStep: cancelRun,
    audit(scope, actorId, action, workflowId, data) {
      audit.push({
        id: nextId(),
        actorId,
        actorKind: "person",
        action,
        targetType: "workflow",
        targetId: workflowId,
        at: now(),
        organizationId: scope.organizationId,
        workspaceId: scope.workspaceId,
        environment: scope.environment as EnvironmentName,
        data,
      });
    },
  });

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
    workflows: workflows.queue,
    runs: {
      ...brain.runs,
      ...signals.runs,
      async claim(_worker, leaseSeconds) {
        // Como o banco: cancelamento que ficou sem trabalhador termina aqui.
        for (const [i, x] of runs.entries()) {
          const stranded =
            x.status === "queued" ||
            x.status === "awaiting_approval" ||
            (x.status === "running" && x.leaseUntil < now().getTime());
          if (!x.cancelRequested || !stranded) continue;
          runs[i] = { ...x, status: "canceled", error: "cancelada", finishedAt: now(), leaseUntil: 0 };
          nextTurn(x.id);
        }
        // Como o banco: cancelar o pedido cancela as partes; a última que termina chama o Chefe de volta (spec 102).
        for (const [i, x] of runs.entries()) {
          if (x.parentCallId === null || !ACTIVE.includes(x.status) || x.cancelRequested) continue;
          if (runs[runBy(x.parentRunId ?? "")]?.status !== "canceled") continue;
          runs[i] = {
            ...x,
            cancelRequested: true,
            ...(x.status === "running" ? {} : { status: "canceled" as const, finishedAt: now() }),
          };
        }
        for (const [i, x] of runs.entries())
          if (
            x.waitingTeam &&
            !runs.some((c) => c.parentRunId === x.id && c.parentCallId !== null && ACTIVE.includes(c.status))
          )
            runs[i] = { ...x, waitingTeam: false };
        // Como o banco: pula agentes no limite de concorrência e prioriza a organização com menos execuções rodando.
        const limitOf = (agentId: string) => agents.find((a) => a.id === agentId)?.maxConcurrency ?? 2;
        const r = runs
          .filter(
            (x) =>
              !x.cancelRequested &&
              !x.waitingTeam &&
              agents.find((a) => a.id === x.agentId)?.pausedAt === null &&
              (x.status === "queued" || (x.status === "running" && x.leaseUntil < now().getTime())) &&
              runningCount((y) => y.agentId === x.agentId) < limitOf(x.agentId),
          )
          .sort(
            (a, b) =>
              runningCount((y) => y.organizationId === a.organizationId) -
                runningCount((y) => y.organizationId === b.organizationId) ||
              a.createdAt.getTime() - b.createdAt.getTime(),
          )[0];
        if (r === undefined) return null;
        const agent = agents.find((a) => a.id === r.agentId);
        const claimed = {
          ...r,
          status: "running" as const,
          token: r.token + 1,
          leaseUntil: now().getTime() + leaseSeconds * 1000,
          claims: r.claims + 1,
        };
        runs[runBy(r.id)] = claimed;
        return {
          runId: r.id,
          token: claimed.token,
          model:
            agent?.model === "team/default"
              ? `team/${agentDefaults.get(scopeKey(r))?.modelTeam ?? "balanced"}`
              : (agent?.model ?? ""),
          instructions: (agent?.instructions ?? "") + skillsText(r.agentId),
          input: r.input,
          maxSteps: r.maxSteps,
          budgetMicros: r.budgetMicros,
          doneWhen: r.doneWhen,
          history: [
            ...runs
              .filter(
                (p) =>
                  r.conversationId !== null &&
                  p.conversationId === r.conversationId &&
                  p.id !== r.id &&
                  p.status === "completed" &&
                  p.createdAt.getTime() <= r.createdAt.getTime(),
              )
              .map((p) => ({ at: p.createdAt.getTime(), input: p.input as string | null, output: p.output })),
            ...queue
              .filter(
                (m) =>
                  r.conversationId !== null &&
                  m.conversationId === r.conversationId &&
                  (m.status === "held" || m.status === "sent") &&
                  m.createdAt.getTime() <= r.createdAt.getTime(),
              )
              .map((m) => ({
                at: m.createdAt.getTime(),
                input: m.kind === "inbound" ? m.body : null,
                output: m.kind === "reply" ? `[pessoa] ${m.body}` : null,
              })),
          ]
            .sort((x, y) => x.at - y.at)
            .slice(-40)
            .map(({ input, output }) => ({ input, output })),
          requesterChain: r.requesterChain,
          organizationId: r.organizationId,
          workspaceId: r.workspaceId,
          agentId: r.agentId,
          area: agent?.area ?? "atendimento",
          work: agent?.work ?? null,
          autonomy: agent?.autonomy ?? "undoable",
          purpose: r.purpose,
          conduct: conduct.rulesOf(r.organizationId),
          reviewDeliveries:
            agent?.reviewDeliveries === true || agentDefaults.get(scopeKey(r))?.reviewDeliveries === true,
        };
      },
      async resources(runId, token) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        const same = (x: RunScope) =>
          x.organizationId === r.organizationId && x.workspaceId === r.workspaceId && x.environment === r.environment;
        const granted = agentConnections.filter((k) => k.agentId === r.agentId).map((k) => k.connectionId);
        return {
          models: modelConnections.filter(same).map(({ vendor, keySealed, models }) => ({ vendor, keySealed, models })),
          apps: mcpConnections
            .filter((c) => same(c) && granted.includes(c.id) && c.status === "active" && c.scope === "workspace")
            .map((c) => ({
              connectionId: c.id,
              name: c.name,
              url: c.url,
              authSealed: c.authSealed,
              tools: mcpTools
                .filter((t) => t.connectionId === c.id && t.status === "active")
                .map(({ name, definition, undo }) => ({ name, definition, undo })),
            })),
        };
      },
      async saveConnectionAuth(runId, token, connectionId, authSealed) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        const i = mcpConnections.findIndex((c) => c.id === connectionId);
        const c = mcpConnections[i];
        if (
          c === undefined ||
          !agentConnections.some((k) => k.agentId === r?.agentId && k.connectionId === connectionId)
        )
          return false;
        mcpConnections[i] = { ...c, authSealed };
        return true;
      },
      async journal(runId, token) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        return runEvents
          .filter((e) => e.runId === runId)
          .map((e) => ({ seq: e.seq, kind: e.kind, data: e.data }) as JournalEvent);
      },
      async append(runId, token, kind, data) {
        // Como o banco: cancelada ainda grava o que já rodou; quem perdeu o aluguel, não.
        if (!holds(runId, token)) throw new LeaseLost();
        const seq = runEvents.filter((e) => e.runId === runId).length + 1;
        const stored = JSON.parse(JSON.stringify(data ?? {}));
        runEvents.push({ runId, seq, kind, data: stored, at: now() });
        // Como o banco: o custo de cada turno do modelo soma no gasto da execução (spec 043).
        const cost =
          kind === "model_turn"
            ? Number(stored?.usage?.costMicros ?? 0)
            : kind === "review"
              ? (stored as CrossReview).opinions.reduce((n, o) => n + o.usage.costMicros, 0)
              : 0;
        const index = runBy(runId);
        const r = runs[index];
        if (r !== undefined)
          runs[index] = {
            ...r,
            spentMicros: r.spentMicros + Math.floor(cost),
            review: kind === "review" && (stored as CrossReview).callId === null ? (stored as CrossReview) : r.review,
          };
        return seq;
      },
      async takeSteers(runId, token) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined || r.conversationId === null) return [];
        const taken: { seq: number; body: string }[] = [];
        const pending = queue
          .filter((m) => m.conversationId === r.conversationId && m.status === "steer_pending")
          .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
        for (const m of pending) {
          const seq = pushEvent(runId, "steer", { messageId: m.id, body: m.body, by: m.createdBy });
          queue[queue.findIndex((x) => x.id === m.id)] = { ...m, status: "steered", runId };
          taken.push({ seq, body: m.body });
        }
        return taken;
      },
      async delegate(runId, token, agentName, task) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        const target = agents
          .filter(
            (a) =>
              a.workspaceId === r.workspaceId &&
              a.environment === r.environment &&
              a.name.toLowerCase() === agentName.trim().toLowerCase(),
          )
          .at(-1);
        if (target === undefined) return null;
        const child = newRun({
          scope: { organizationId: r.organizationId, workspaceId: r.workspaceId, environment: r.environment },
          agentId: target.id,
          input: task.slice(0, 20000),
          createdBy: r.createdBy,
          conversationId: null,
          parentRunId: r.id,
          requesterChain: [...r.requesterChain, { kind: "agent", id: r.agentId }],
          budgetMicros: null,
          doneWhen: null,
        });
        return child.id;
      },
      async team(runId, token) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        return agents
          .filter(
            (a) =>
              a.workspaceId === r.workspaceId &&
              a.environment === r.environment &&
              a.pausedAt === null &&
              a.id !== r.agentId,
          )
          .map((a) => ({ name: a.name, area: a.area, title: members.find((m) => m.id === a.memberId)?.title ?? null }));
      },
      async split(runId, token, callId, parts) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const index = runBy(runId);
        const r = runs[index];
        if (r === undefined) throw new LeaseLost();
        const made = () => runs.filter((c) => c.parentRunId === runId && c.parentCallId === callId);
        if (made().length === 0) {
          const few = parts.slice(0, 8);
          const share =
            r.budgetMicros === null
              ? null
              : Math.max(1, Math.floor((r.budgetMicros - r.spentMicros) / Math.max(1, few.length)));
          for (const [i, part] of few.entries()) {
            const target = agents
              .filter(
                (a) =>
                  a.workspaceId === r.workspaceId &&
                  a.environment === r.environment &&
                  a.pausedAt === null &&
                  a.name.toLowerCase() === part.agent.trim().toLowerCase(),
              )
              .at(-1);
            // Como o banco: quem já está na cadeia não recebe parte.
            if (target === undefined || target.id === r.agentId || part.task.trim() === "") continue;
            if (r.requesterChain.some((l) => l.kind === "agent" && l.id === target.id)) continue;
            newRun({
              scope: { organizationId: r.organizationId, workspaceId: r.workspaceId, environment: r.environment },
              agentId: target.id,
              input: part.task.slice(0, 20000),
              createdBy: r.createdBy,
              conversationId: null,
              parentRunId: r.id,
              parentCallId: callId,
              parentPart: i + 1,
              requesterChain: [...r.requesterChain, { kind: "agent", id: r.agentId }],
              budgetMicros: share,
              doneWhen: null,
            });
          }
        }
        if (made().some((c) => ACTIVE.includes(c.status))) {
          runs[index] = { ...r, status: "queued", waitingTeam: true, leaseUntil: 0 };
          return null;
        }
        return made().map((c) => ({
          part: c.parentPart ?? 0,
          agent: agents.find((a) => a.id === c.agentId)?.name ?? "",
          status: c.status,
          closing: c.closing,
          output: c.output?.slice(0, 4000) ?? null,
          error: c.error,
          escalation: c.escalation,
        }));
      },
      async artifactWrite(runId, token, input) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        if (input.content.length < 1 || input.content.length > 200_000) return { status: "invalid" };
        const at = now();
        let index: number;
        let version: number;
        if (input.artifactId === null) {
          if (!["documento", "relatorio", "apresentacao"].includes(input.kind) || input.title.trim() === "")
            return { status: "invalid" };
          artifacts.push({
            id: nextId(),
            agentId: r.agentId,
            runId: r.id,
            kind: input.kind as ArtifactKind,
            title: input.title.trim().slice(0, 200),
            currentVersion: 1,
            createdAt: at,
            updatedAt: at,
            organizationId: r.organizationId,
            workspaceId: r.workspaceId,
            environment: r.environment,
            deleted: false,
          });
          index = artifacts.length - 1;
          version = 1;
        } else {
          index = artifacts.findIndex(
            (a) =>
              a.id === input.artifactId &&
              a.workspaceId === r.workspaceId &&
              a.environment === r.environment &&
              !a.deleted,
          );
          const a = artifacts[index];
          if (a === undefined) return { status: "not_found" };
          version = a.currentVersion + 1;
          artifacts[index] = { ...a, currentVersion: version, updatedAt: at };
        }
        const artifact = artifacts[index];
        if (artifact === undefined) return { status: "not_found" };
        artifactVersions.push({
          artifactId: artifact.id,
          version,
          content: input.content,
          authorKind: "agent",
          authorId: r.agentId,
          runId: r.id,
          note: input.note?.slice(0, 500) ?? null,
          createdAt: at,
        });
        artifactComments.forEach((c, i) => {
          if (c.artifactId === artifact.id && c.runId === r.id && c.status === "open")
            artifactComments[i] = { ...c, status: "applied", appliedVersion: version };
        });
        return { status: "ok", artifactId: artifact.id, version };
      },
      async appWrite(runId, token, input) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        if (input.source.length < 1 || input.source.length > 100_000) return { status: "invalid" };
        const at = now();
        let app: StoredApp | undefined;
        let version: number;
        if (input.appId === null) {
          if (input.title.trim() === "") return { status: "invalid" };
          app = {
            id: nextId(),
            agentId: r.agentId,
            runId: r.id,
            title: input.title.trim().slice(0, 200),
            currentVersion: 1,
            approvedCapabilities: null,
            approvedBy: null,
            createdAt: at,
            updatedAt: at,
            organizationId: r.organizationId,
            workspaceId: r.workspaceId,
            environment: r.environment,
            deleted: false,
          };
          miniApps.push(app);
          version = 1;
        } else {
          const index = miniApps.findIndex(
            (a) =>
              a.id === input.appId && a.workspaceId === r.workspaceId && a.environment === r.environment && !a.deleted,
          );
          const found = miniApps[index];
          if (found === undefined) return { status: "not_found" };
          version = found.currentVersion + 1;
          const keep = found.approvedCapabilities !== null && sameCaps(found.approvedCapabilities, input.capabilities);
          app = {
            ...found,
            currentVersion: version,
            updatedAt: at,
            approvedCapabilities: keep ? found.approvedCapabilities : null,
          };
          miniApps[index] = app;
        }
        miniAppVersions.push({
          appId: app.id,
          version,
          source: input.source,
          capabilities: [...input.capabilities],
          runId: r.id,
          note: input.note?.slice(0, 500) ?? null,
          createdAt: at,
        });
        return { status: "ok", appId: app.id, version };
      },
      async dueRoutines(limit) {
        const t = now().getTime();
        return routines
          .filter(
            (r) =>
              !r.deleted &&
              !r.paused &&
              r.nextRunAt.getTime() <= t &&
              agents.find((a) => a.id === r.agentId)?.pausedAt === null,
          )
          .sort((a, b) => a.nextRunAt.getTime() - b.nextRunAt.getTime())
          .slice(0, limit)
          .map((r) => ({
            id: r.id,
            kind: r.kind,
            atTime: r.atTime,
            weekday: r.weekday,
            everyHours: r.everyHours,
            timezone: r.timezone,
            nextRunAt: r.nextRunAt,
          }));
      },
      async fireRoutine(id, expected, next) {
        const i = routines.findIndex((r) => r.id === id);
        const rt = routines[i];
        if (
          rt === undefined ||
          rt.deleted ||
          rt.paused ||
          rt.nextRunAt.getTime() !== expected.getTime() ||
          next <= expected
        )
          return null;
        const agent = agents.find((a) => a.id === rt.agentId);
        const scope = { organizationId: rt.organizationId, workspaceId: rt.workspaceId, environment: rt.environment };
        if (rt.purpose === "brain_curation") {
          const due = signals.due(scope);
          let last: string | null = null;
          for (const s of due) {
            last = newRun({
              scope,
              agentId: rt.agentId,
              input: curationTask(s.subject),
              createdBy: rt.createdBy,
              conversationId: null,
              parentRunId: null,
              requesterChain: [{ kind: "person", id: rt.createdBy }],
              budgetMicros: agent?.runBudgetMicros ?? agentDefaults.get(scopeKey(scope))?.runBudgetMicros ?? null,
              doneWhen: null,
              routineId: rt.id,
              purpose: "brain_curation",
            }).id;
            signals.assign(s.id, last);
          }
          routines[i] = { ...rt, nextRunAt: next };
          return last;
        }
        const run = newRun({
          scope,
          agentId: rt.agentId,
          input: rt.task,
          createdBy: rt.createdBy,
          conversationId: null,
          parentRunId: null,
          requesterChain: [{ kind: "person", id: rt.createdBy }],
          budgetMicros: agent?.runBudgetMicros ?? agentDefaults.get(scopeKey(scope))?.runBudgetMicros ?? null,
          doneWhen: rt.doneWhen,
          routineId: rt.id,
        });
        routines[i] = { ...rt, nextRunAt: next };
        return run.id;
      },
      async saveFile(runId, token, name, mime, content) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        const body = content.slice(0, 200_000);
        const file = {
          id: nextId(),
          agentId: r.agentId,
          runId: r.id,
          name: name.trim().slice(0, 200),
          mime,
          content: body,
          sizeBytes: new TextEncoder().encode(body).length,
          createdAt: now(),
          organizationId: r.organizationId,
          workspaceId: r.workspaceId,
          environment: r.environment,
          deleted: false,
        };
        files.push(file);
        return file.id;
      },
      async mapPropose(runId, token, p) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        const name = p.name.trim();
        if (!KINDS.includes(p.kind) || name.length < 1 || name.length > 120) return { status: "invalid" };
        if (p.targetKind !== null && !KINDS.includes(p.targetKind)) return { status: "invalid" };
        const scope = { organizationId: r.organizationId, workspaceId: r.workspaceId, environment: r.environment };
        const entity = upsertEntity(scope, p.kind as EntityKind, name);
        const receipt = {
          status: "proposed" as const,
          sourceKind: "agent" as const,
          sourceId: r.agentId,
          runId: r.id,
          createdAt: now(),
          ...scope,
        };
        if (p.fact !== null && p.fact.trim() !== "") {
          mapFacts.push({ id: nextId(), entityId: entity.id, text: p.fact.trim().slice(0, 500), ...receipt });
        }
        if (p.relation !== null && p.targetKind !== null && (p.targetName ?? "").trim() !== "") {
          const target = upsertEntity(scope, p.targetKind as EntityKind, (p.targetName ?? "").trim());
          const relation = p.relation.trim().slice(0, 80);
          if (
            target.id !== entity.id &&
            !mapLinks.some((l) => l.fromId === entity.id && l.toId === target.id && l.relation === relation)
          ) {
            mapLinks.push({ id: nextId(), fromId: entity.id, toId: target.id, relation, ...receipt });
          }
        }
        return { status: "ok", entityId: entity.id };
      },
      async notes(runId, token) {
        const r = holder(runId, token);
        return notesOf(r).map((m) => ({ id: m.id, content: m.content, pinned: m.pinned }));
      },
      async remember(runId, token, content, replaces = null) {
        const r = holder(runId, token);
        const at = now();
        const body = content.trim().slice(0, 2000);
        const mine = notesOf(r);
        const old = mine.find((m) => m.id === replaces && m.source === "agent");
        const saved = (id: string, action: string) =>
          audit.push({
            id: nextId(),
            actorId: r.agentId,
            actorKind: "agent",
            action,
            targetType: "agent_memory",
            targetId: id,
            at,
            environment: r.environment as EnvironmentName,
            organizationId: r.organizationId,
            workspaceId: r.workspaceId,
            data: { agentId: r.agentId, runId: r.id },
          });
        if (old !== undefined) {
          memories[memories.indexOf(old)] = { ...old, content: body, updatedAt: at };
          saved(old.id, "memory.corrected");
          return { id: old.id, outcome: "replaced" };
        }
        const known = mine.findLast((m) => m.content.trim().toLowerCase() === body.toLowerCase());
        if (known !== undefined) return { id: known.id, outcome: "known" };
        const memory = {
          id: nextId(),
          agentId: r.agentId,
          content: body,
          source: "agent" as const,
          pinned: false,
          createdBy: r.agentId,
          createdAt: at,
          updatedAt: at,
          organizationId: r.organizationId,
          workspaceId: r.workspaceId,
          environment: r.environment,
          deleted: false,
        };
        memories.push(memory);
        saved(memory.id, "memory.saved");
        return { id: memory.id, outcome: replaces === null ? "saved" : "kept" };
      },
      async tables(runId, token) {
        const r = holder(runId, token);
        return orgTables
          .flatMap((t) => {
            const access = runAccess(r, t);
            return access === null ? [] : [{ id: t.id, name: t.name, columns: t.columns, access }];
          })
          .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      },
      async tableRows(runId, token, tableId, max) {
        const r = holder(runId, token);
        const t = orgTables.find((x) => x.id === tableId);
        if (t === undefined || runAccess(r, t) === null) return null;
        const all = tableRows.filter((x) => x.tableId === tableId && !x.deleted);
        return { total: all.length, rows: all.slice(-max).map((x) => ({ id: x.id, data: x.data })) };
      },
      async tableUpdate(runId, token, tableId, rowId, values) {
        const r = holder(runId, token);
        const t = orgTables.find((x) => x.id === tableId);
        const access = t === undefined ? null : runAccess(r, t);
        if (t === undefined || access === null) return { status: "not_found" };
        if (access !== "write") return { status: "forbidden" };
        const entries = Object.entries(values);
        if (entries.length === 0) return { status: "invalid", field: "values" };
        for (const [key, value] of entries) {
          const column = t.columns.find((c) => c.key === key);
          if (column === undefined || !COLUMN_OK(column.type, value)) return { status: "invalid", field: key };
        }
        const i = tableRows.findIndex((x) => x.id === rowId && x.tableId === tableId && !x.deleted);
        const row = tableRows[i];
        if (row === undefined) return { status: "not_found" };
        const at = now();
        const next = { ...row, data: { ...row.data, ...values }, version: row.version + 1, updatedAt: at };
        tableRows[i] = next;
        rowVersions.push({ rowId, version: next.version, data: next.data, deleted: false });
        audit.push({
          id: nextId(),
          actorId: r.agentId,
          actorKind: "agent",
          action: "table.row_updated",
          targetType: "org_table",
          targetId: t.id,
          at,
          environment: r.environment as EnvironmentName,
          organizationId: r.organizationId,
          workspaceId: r.workspaceId,
          data: { rowId, version: next.version, runId: r.id, values },
        });
        return { status: "ok", rowId };
      },
      async files(runId, token) {
        const r = holder(runId, token);
        return files
          .filter((f) => !f.deleted && f.workspaceId === r.workspaceId && f.environment === r.environment)
          .map((f) => ({ id: f.id, name: f.name, at: f.createdAt.toISOString() }))
          .reverse();
      },
      async fileText(runId, token, fileId) {
        const r = holder(runId, token);
        const file = files.find(
          (f) => f.id === fileId && !f.deleted && f.workspaceId === r.workspaceId && f.environment === r.environment,
        );
        return file?.content ?? null;
      },
      async tableInsert(runId, token, tableName, values) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const r = runs[runBy(runId)];
        if (r === undefined) throw new LeaseLost();
        const t = orgTables.find(
          (x) =>
            x.workspaceId === r.workspaceId &&
            x.environment === r.environment &&
            x.name.toLowerCase() === tableName.trim().toLowerCase(),
        );
        if (t === undefined) return { status: "not_found" };
        const member = agents.find((a) => a.id === r.agentId)?.memberId ?? null;
        const mine = member === null ? [] : teamsOf(member);
        if (!t.grants.some((g) => g.access === "write" && mine.includes(g.teamId))) return { status: "forbidden" };
        const entries = Object.entries(values);
        if (entries.length === 0) return { status: "invalid", field: "values" };
        for (const [key, value] of entries) {
          const column = t.columns.find((c) => c.key === key);
          if (column === undefined || !COLUMN_OK(column.type, value)) return { status: "invalid", field: key };
        }
        const at = now();
        const row: StoredRow = {
          id: nextId(),
          tableId: t.id,
          data: { ...values },
          version: 1,
          createdByKind: "agent",
          createdBy: r.agentId,
          createdAt: at,
          updatedAt: at,
          deleted: false,
        };
        tableRows.push(row);
        rowVersions.push({ rowId: row.id, version: 1, data: row.data, deleted: false });
        audit.push({
          id: nextId(),
          actorId: r.agentId,
          actorKind: "agent",
          action: "table.row_inserted",
          targetType: "org_table",
          targetId: t.id,
          at,
          environment: r.environment as EnvironmentName,
          organizationId: r.organizationId,
          workspaceId: r.workspaceId,
          data: { rowId: row.id, runId: r.id, values },
        });
        return { status: "ok", rowId: row.id };
      },
      async requestApproval(runId, token, call, conduct = null) {
        if (leaseState(runId, token) !== "ok") throw new LeaseLost();
        const index = runBy(runId);
        const r = runs[index];
        if (r === undefined) throw new LeaseLost();
        let approval = approvals.find((a) => a.runId === runId && a.callId === call.id);
        if (approval === undefined) {
          approval = {
            id: nextId(),
            runId,
            callId: call.id,
            tool: call.name,
            arguments: call.arguments,
            status: "pending",
            requestedAt: now(),
            decidedBy: null,
            decidedAt: null,
            review: reviewOf(runId, call.id),
            conduct,
            organizationId: r.organizationId,
            workspaceId: r.workspaceId,
            environment: r.environment,
          };
          approvals.push(approval);
          pushEvent(runId, "approval_requested", {
            approvalId: approval.id,
            callId: call.id,
            tool: call.name,
            arguments: call.arguments,
            ...(conduct === null ? {} : { conduct }),
          });
        }
        runs[index] = { ...r, status: "awaiting_approval", leaseUntil: 0 };
        return approval.id;
      },
      async heartbeat(runId, token, leaseSeconds) {
        const state = leaseState(runId, token);
        const index = runBy(runId);
        const r = runs[index];
        if (state === "ok" && r !== undefined)
          runs[index] = { ...r, leaseUntil: now().getTime() + leaseSeconds * 1000 };
        return state;
      },
      async finish(runId, token, outcome) {
        const index = runBy(runId);
        const r = runs[index];
        if (r === undefined || r.status !== "running" || r.token !== token) throw new LeaseLost();
        runs[index] = {
          ...r,
          status: outcome.status,
          output: outcome.output,
          error: outcome.error,
          escalation: outcome.status === "escalated" ? (outcome.escalation ?? null) : null,
          closing:
            outcome.status === "escalated"
              ? "blocked"
              : outcome.status === "completed"
                ? (outcome.closing ?? "needs_review")
                : null,
          evidence:
            outcome.status === "completed" && outcome.closing === "delivered" ? (outcome.evidence ?? null) : null,
          finishedAt: now(),
          leaseUntil: 0,
        };
        nextTurn(runId);
      },
    },
    webhooks: {
      async claim(batch) {
        const due = deliveries
          .filter((d) => (d.status === "pending" || d.status === "sending") && d.nextAttemptAt <= now().getTime())
          .slice(0, batch);
        const claimed: ClaimedDelivery[] = [];
        for (const d of due) {
          const endpoint = endpoints.find((e) => e.id === d.endpointId && e.active);
          if (endpoint === undefined) continue;
          const index = deliveries.indexOf(d);
          deliveries[index] = { ...d, status: "sending", nextAttemptAt: now().getTime() + 60_000 };
          claimed.push({
            id: d.id,
            url: endpoint.url,
            secretSealed: endpoint.secretSealed,
            eventId: d.eventId,
            eventType: d.eventType,
            payload: d.payload,
            attempts: d.attempts,
          });
        }
        return claimed;
      },
      async result(id, outcome) {
        const index = deliveries.findIndex((d) => d.id === id && d.status === "sending");
        const d = deliveries[index];
        if (d === undefined) return;
        const attempts = d.attempts + 1;
        deliveries[index] = {
          ...d,
          attempts,
          lastStatusCode: outcome.statusCode,
          lastError: outcome.error,
          status: outcome.ok ? "delivered" : attempts >= 6 ? "failed" : "pending",
          deliveredAt: outcome.ok ? now() : null,
          nextAttemptAt: now().getTime() + (BACKOFF_MS[Math.min(attempts, 6) - 1] ?? 43_200_000),
        };
      },
    },
    async staffRole(userId) {
      return staffRoleOf(userId);
    },
    async staffOrganizations(userId, search) {
      if (staffRoleOf(userId) === null) return "forbidden";
      return seed.organizations
        .filter((o) => search === "" || o.name.toLowerCase().includes(search.toLowerCase()))
        .map((o) => ({
          id: o.id,
          name: o.name,
          slug: o.id,
          country: "BR",
          enterpriseName: seed.enterprises.find((e) => e.id === o.enterpriseId)?.name ?? "",
          planKey: accounts.get(o.id)?.planKey ?? "free",
          people: o.members.length,
          workspaces: seed.workspaces.filter((w) => w.organizationId === o.id && w.archived !== true).length,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    },
    async staffImpersonate(userId, input) {
      const role = staffRoleOf(userId);
      if (role !== "support" && role !== "super_admin") return "forbidden";
      if (!seed.organizations.some((o) => o.id === input.organizationId)) return "not_found";
      const session = {
        id: nextId(),
        organizationId: input.organizationId,
        staffUserId: userId,
        reason: input.reason,
        expiresAt: new Date(now().getTime() + input.minutes * 60_000),
      };
      impersonations.push(session);
      staffLog.push({
        id: nextId(),
        actorName: seed.users.find((u) => u.id === userId)?.name ?? "",
        action: "support.impersonation_started",
        targetId: input.organizationId,
        reason: input.reason,
        at: now(),
      });
      orgAudit.push({ organizationId: input.organizationId, actorId: userId, action: "support.impersonation_started" });
      return { id: session.id, expiresAt: session.expiresAt };
    },
    async staffOrganizationView(userId, organizationId): Promise<ImpersonationView | "forbidden"> {
      const role = staffRoleOf(userId);
      const session = impersonations.find(
        (i) =>
          i.organizationId === organizationId && i.staffUserId === userId && i.expiresAt.getTime() > now().getTime(),
      );
      const org = seed.organizations.find((o) => o.id === organizationId);
      if ((role !== "support" && role !== "super_admin") || session === undefined || org === undefined)
        return "forbidden";
      return {
        organization: {
          id: org.id,
          name: org.name,
          country: "BR",
          enterprise: seed.enterprises.find((e) => e.id === org.enterpriseId)?.name ?? "",
        },
        expiresAt: session.expiresAt,
        reason: session.reason,
        plan: accounts.get(org.id)?.planKey ?? "free",
        workspaces: seed.workspaces
          .filter((w) => w.organizationId === org.id && w.archived !== true)
          .map((w) => ({ id: w.id, name: w.name, slug: w.slug })),
        people: org.members.map((id) => {
          const u = seed.users.find((x) => x.id === id);
          return {
            name: u?.name ?? "",
            email: u?.email ?? "",
            role: (org.owners ?? []).includes(id) ? "owner" : "member",
          };
        }),
        audit: orgAudit
          .filter((a) => a.organizationId === org.id)
          .slice(-20)
          .reverse()
          .map((a) => ({ action: a.action, at: now() })),
      };
    },
    async staffAudit(userId, limit) {
      if (staffRoleOf(userId) !== "super_admin") return "forbidden";
      return staffLog.slice(-limit).reverse();
    },
    clients: clients.store,
    async resolveApiKey(secret) {
      const hash = await sha256Hex(secret);
      const key = apiKeys.find((k) => k.secretHash === hash && k.revokedAt === null);
      if (key === undefined || !isMemberOf(key.createdBy, key.organizationId)) return null;
      return {
        id: key.id,
        userId: key.createdBy,
        organizationId: key.organizationId,
        workspaceId: key.workspaceId,
        environment: key.environment,
        scopes: key.scopes,
      };
    },
    async inBilling(userId, organizationId, work) {
      if (!isMemberOf(userId, organizationId)) return null;
      const tx: BillingTx = {
        async view(ledgerLimit) {
          const account = accountOf(organizationId);
          const { subscriptionId: _s, ...publicAccount } = account;
          return {
            account: publicAccount,
            plans: DEFAULT_PLANS,
            balance: balanceOf(organizationId, account.cycleStart),
            ledger: ledger
              .filter((e) => e.organizationId === organizationId)
              .slice(-ledgerLimit)
              .reverse()
              .map(({ organizationId: _o, cycleStart: _c, reference: _r, ...e }) => e),
          };
        },
        async applySubscription(input) {
          const current = accountOf(organizationId);
          if (ledger.some((e) => e.organizationId === organizationId && e.reference === input.reference)) return false;
          const left = balanceOf(organizationId, current.cycleStart);
          if (left > 0) {
            post(organizationId, current.cycleStart, {
              kind: "expire",
              amount: -left,
              reason: "cycle.replaced",
              reference: `expire:${input.reference}`,
              actorId: null,
            });
          }
          accounts.set(organizationId, {
            ...current,
            planKey: input.planKey,
            holderUserId: input.holderUserId,
            status: "active",
            provider: input.provider,
            cycleStart: input.cycleStart,
            cycleEnd: input.cycleEnd,
            subscriptionId: input.subscriptionId,
          });
          const credits = planOf(input.planKey)?.creditsPerCycle ?? 0;
          if (credits > 0) {
            post(organizationId, input.cycleStart, {
              kind: "grant",
              amount: credits,
              reason: `plan.${input.planKey}`,
              reference: input.reference,
              actorId: null,
            });
          }
          return true;
        },
        async cancelSubscription({ reference }) {
          const current = accountOf(organizationId);
          if (current.planKey === "free") return false;
          const start = now();
          accounts.set(organizationId, {
            ...current,
            planKey: "free",
            status: "active",
            provider: null,
            subscriptionId: null,
            cycleStart: start,
            cycleEnd: new Date(start.getTime() + FREE_CYCLE_MS),
          });
          post(organizationId, start, {
            kind: "grant",
            amount: planOf("free")?.creditsPerCycle ?? 0,
            reason: "plan.free",
            reference,
            actorId: null,
          });
          return true;
        },
        async appendAudit(entry) {
          orgAudit.push({ organizationId, actorId: userId, action: entry.action });
        },
      };
      return work(tx);
    },
    async inDirectory(userId, organizationId, work) {
      if (!isMemberOf(userId, organizationId)) return null;
      const here = <T extends { organizationId: string }>(x: T) => x.organizationId === organizationId;
      const strip = <T extends { organizationId: string }>({ organizationId: _o, ...rest }: T) => rest;
      const tx: DirectoryTx = {
        async read() {
          return {
            visibilityRule: visibilityRules.get(organizationId) ?? "team",
            members: members.filter(here).map(strip),
            departments: departments.filter(here).map(strip),
            teams: teams.filter(here).map(strip),
            memberships: teamMemberships.filter(here).map(strip),
          };
        },
        async createDepartment(input) {
          if (input.parentId !== null && !departments.some((d) => here(d) && d.id === input.parentId))
            return "not_found";
          if (departments.some((d) => here(d) && d.parentId === input.parentId && d.name === input.name)) {
            throw new AccessNameTaken();
          }
          const d = { id: nextId(), name: input.name, parentId: input.parentId, leadMemberId: null, organizationId };
          departments.push(d);
          return strip(d);
        },
        async updateDepartment(input) {
          const index = departments.findIndex((d) => here(d) && d.id === input.id);
          const current = departments[index];
          if (current === undefined) return "not_found";
          let next = current;
          if (input.parentId !== undefined) {
            if (input.parentId !== null) {
              if (!departments.some((d) => here(d) && d.id === input.parentId)) return "not_found";
              for (let at: string | null = input.parentId; at !== null; ) {
                if (at === current.id) return "cycle";
                at = departments.find((d) => d.id === at)?.parentId ?? null;
              }
            }
            next = { ...next, parentId: input.parentId };
          }
          if (input.leadMemberId !== undefined) {
            if (input.leadMemberId !== null) {
              const lead = members.find((m) => here(m) && m.id === input.leadMemberId);
              if (lead === undefined) return "not_found";
              if (lead.kind !== "person") return "not_person";
            }
            next = { ...next, leadMemberId: input.leadMemberId };
          }
          departments[index] = next;
          return strip(next);
        },
        async deleteDepartment(id) {
          const index = departments.findIndex((d) => here(d) && d.id === id);
          if (index < 0) return "not_found";
          if (departments.some((d) => d.parentId === id) || teams.some((t) => t.departmentId === id)) return "in_use";
          departments.splice(index, 1);
          return "ok";
        },
        async createTeam(input) {
          if (!departments.some((d) => here(d) && d.id === input.departmentId)) return "not_found";
          if (teams.some((t) => t.departmentId === input.departmentId && t.name === input.name)) {
            throw new AccessNameTaken();
          }
          const t = { id: nextId(), name: input.name, departmentId: input.departmentId, organizationId };
          teams.push(t);
          return strip(t);
        },
        async deleteTeam(id) {
          const index = teams.findIndex((t) => here(t) && t.id === id);
          if (index < 0) return false;
          teams.splice(index, 1);
          for (let i = teamMemberships.length - 1; i >= 0; i -= 1)
            if (teamMemberships[i]?.teamId === id) teamMemberships.splice(i, 1);
          return true;
        },
        async addToTeam(input) {
          if (!teams.some((t) => here(t) && t.id === input.teamId)) return "not_found";
          const member = members.find((m) => here(m) && m.id === input.memberId);
          if (member === undefined) return "not_found";
          if (input.role === "lead" && member.kind !== "person") return "not_person";
          const index = teamMemberships.findIndex((t) => t.teamId === input.teamId && t.memberId === input.memberId);
          const existing = teamMemberships[index];
          if (existing !== undefined) {
            const updated = { ...existing, role: input.role };
            teamMemberships[index] = updated;
            return strip(updated);
          }
          const m = { id: nextId(), ...input, organizationId };
          teamMemberships.push(m);
          return strip(m);
        },
        async removeFromTeam(id) {
          const index = teamMemberships.findIndex((t) => here(t) && t.id === id);
          if (index < 0) return false;
          teamMemberships.splice(index, 1);
          return true;
        },
        async updateAgentMember(input) {
          const index = members.findIndex((m) => here(m) && m.id === input.memberId && m.kind === "agent");
          const current = members[index];
          if (current === undefined) return "not_found";
          if (input.responsibleUserId !== undefined && !isMemberOf(input.responsibleUserId, organizationId))
            return "not_person";
          members[index] = {
            ...current,
            ...(input.title === undefined ? {} : { title: input.title }),
            ...(input.responsibleUserId === undefined ? {} : { responsibleUserId: input.responsibleUserId }),
          };
          return "ok";
        },
        async setVisibilityRule(rule) {
          visibilityRules.set(organizationId, rule);
        },
        async appendAudit(entry) {
          orgAudit.push({ organizationId, actorId: userId, action: entry.action });
        },
      };
      return work(tx);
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
        async offboard(target) {
          // Como wwa_offboard_member no banco.
          const org = orgOf(organizationId);
          if (org === undefined || !org.members.includes(target)) return "not_found";
          if (target === userId || (org.owners ?? []).includes(target)) return "conflict";
          let revokedConnections = 0;
          for (const [i, c] of mcpConnections.entries()) {
            if (
              c.organizationId === organizationId &&
              c.scope === "personal" &&
              c.createdBy === target &&
              c.status !== "revoked"
            ) {
              mcpConnections[i] = {
                ...c,
                status: "revoked",
                authSealed: null,
                pendingSealed: null,
                lastError: "a pessoa saiu da organização",
              };
              revokedConnections += 1;
            }
          }
          let releasedConversations = 0;
          for (const [i, c] of conversations.entries()) {
            if (c.organizationId === organizationId && c.handledBy === target) {
              conversations[i] = { ...c, handledBy: null, handledSince: null };
              releasedConversations += 1;
            }
          }
          const before = assignments.length;
          for (let i = assignments.length - 1; i >= 0; i -= 1) {
            const a = assignments[i];
            if (a !== undefined && a.organizationId === organizationId && a.userId === target) assignments.splice(i, 1);
          }
          (org.members as string[]).splice(org.members.indexOf(target), 1);
          return {
            revokedConnections,
            transferredAgents: 0,
            releasedConversations,
            removedAssignments: before - assignments.length,
          };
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
            supportAccess: (() => {
              const access = activeAccess(o.id);
              return access === undefined ? null : { until: access.expiresAt, reason: access.reason };
            })(),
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
    async publicMiniApp(token) {
      const p = livePublication(token);
      if (p === undefined) return null;
      const app = miniApps.find((a) => a.id === p.appId && !a.deleted);
      const v = miniAppVersions.find((x) => x.appId === p.appId && x.version === p.version);
      if (app === undefined || v === undefined || app.approvedCapabilities === null) return null;
      return { title: app.title, source: v.source, capabilities: [...v.capabilities], expiresAt: p.expiresAt };
    },
    async publicMiniAppSubmit(token, data) {
      const p = livePublication(token);
      if (p === undefined) return "not_found";
      const v = miniAppVersions.find((x) => x.appId === p.appId && x.version === p.version);
      if (v === undefined || !v.capabilities.includes("banco")) return "forbidden";
      if (JSON.stringify(data).length > 10_000) return "invalid";
      const row = {
        id: nextId(),
        appId: p.appId,
        data: { ...data },
        createdBy: null,
        publicationId: p.id,
        createdAt: now(),
      };
      miniAppData.push(row);
      return { id: row.id };
    },
    async createOrganization(userId, input) {
      if (!seed.users.some((u) => u.id === userId)) throw new Error("sem identidade");
      const enterpriseId = nextId();
      const organizationId = nextId();
      const workspaceId = nextId();
      const name = input.name.trim().slice(0, 120);
      (seed.enterprises as MemorySeed["enterprises"][number][]).push({
        id: enterpriseId,
        partnerId: "00000000-0000-4000-8000-000000000001",
        name,
      });
      (seed.organizations as MemorySeed["organizations"][number][]).push({
        id: organizationId,
        enterpriseId,
        name,
        members: [userId],
        owners: [userId],
      });
      (seed.workspaces as MemorySeed["workspaces"][number][]).push({
        id: workspaceId,
        organizationId,
        name: "Principal",
        slug: "principal",
      });
      const u = seed.users.find((x) => x.id === userId);
      members.push({
        id: nextId(),
        kind: "person",
        userId,
        name: u?.name ?? "",
        email: u?.email ?? null,
        title: null,
        responsibleUserId: null,
        organizationId,
      });
      orgProfiles.set(organizationId, {
        website: input.website,
        taxId: input.taxId,
        profile: input.profile,
        suggestions: input.suggestions,
      });
      orgAudit.push({ organizationId, actorId: userId, action: "organization.created" });
      return { organizationId, workspaceId };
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
      const tableHere = (id: string) => orgTables.some((t) => t.id === id && scoped(t));
      const pendingProxies = proxies.map((p) => ({ ...p }));
      const publicProxy = ({ organizationId, workspaceId, environment, credentialsSealed, ...profile }: StoredProxy) =>
        profile as ProxyProfileRecord;
      const withSecret = (p: StoredProxy | undefined) =>
        p === undefined ? null : { profile: publicProxy(p), credentialsSealed: p.credentialsSealed };
      const tx: TenantTx = {
        ...clients.tx(ctx),
        ...brain.tx(ctx),
        ...signals.tx(ctx),
        ...workflows.tx(ctx),
        ...conduct.tx(ctx),
        async pauseAgents(agentId) {
          const mine = agents.filter((a) => scoped(a) && (agentId === null || a.id === agentId));
          const agentIds = mine.filter((a) => a.pausedAt === null).map((a) => a.id);
          for (const id of agentIds) {
            const i = agents.findIndex((a) => a.id === id);
            const a = agents[i];
            if (a !== undefined) agents[i] = { ...a, pausedAt: now() };
          }
          const runIds = runs
            .filter(
              (r) =>
                scoped(r) &&
                (agentId === null || r.agentId === agentId) &&
                !r.cancelRequested &&
                (r.status === "queued" || r.status === "running" || r.status === "awaiting_approval"),
            )
            .map((r) => r.id);
          for (const id of runIds) await tx.requestCancel(id);
          return { agentIds, runIds };
        },
        async resumeAgents(agentId) {
          const ids = agents
            .filter((a) => scoped(a) && a.pausedAt !== null && (agentId === null || a.id === agentId))
            .map((a) => a.id);
          for (const id of ids) {
            const i = agents.findIndex((a) => a.id === id);
            const a = agents[i];
            if (a !== undefined) agents[i] = { ...a, pausedAt: null };
          }
          return ids;
        },
        async getOrganizationProfile() {
          const org = seed.organizations.find((o) => o.id === ctx.organizationId);
          const stored = orgProfiles.get(ctx.organizationId);
          return {
            name: org?.name ?? "",
            website: stored?.website ?? null,
            taxId: stored?.taxId ?? null,
            profile: stored?.profile ?? null,
            suggestions: stored?.suggestions ?? null,
          };
        },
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
        async listAgents() {
          return agents.filter(scoped).map(({ organizationId: _o, workspaceId: _w, environment: _e, ...a }) => a);
        },
        async insertAgent(input) {
          // Como o gatilho do banco (spec 134): o agente entra no diretório como membro, com quem criou como responsável.
          const member = {
            id: nextId(),
            kind: "agent" as const,
            userId: null,
            name: input.name,
            email: null,
            title: null,
            responsibleUserId: ctx.userId,
            organizationId: ctx.organizationId,
          };
          members.push(member);
          const agent = {
            id: nextId(),
            ...input,
            work: input.work ?? null,
            autonomy: input.autonomy ?? ("undoable" as const),
            reviewDeliveries: input.reviewDeliveries ?? false,
            maxConcurrency: 2,
            runBudgetMicros: null,
            memberId: member.id,
            pausedAt: null,
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          agents.push(agent);
          const { organizationId: _o, workspaceId: _w, environment: _e, ...visible } = agent;
          return visible;
        },
        async updateAgent(id, patch) {
          const i = agents.findIndex((a) => a.id === id && scoped(a));
          const a = agents[i];
          if (a === undefined) return null;
          const next = { ...a, ...patch };
          agents[i] = next;
          return unscope(next);
        },
        async listModelConnections() {
          return modelConnections.filter(scoped).map(unscope);
        },
        async saveModelConnection(input) {
          const i = modelConnections.findIndex((c) => c.vendor === input.vendor && scoped(c));
          const saved = {
            id: modelConnections[i]?.id ?? nextId(),
            ...input,
            checkedAt: now(),
            createdBy: ctx.userId,
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          if (i >= 0) modelConnections[i] = saved;
          else modelConnections.push(saved);
          return unscope(saved);
        },
        async removeModelConnection(vendor) {
          const i = modelConnections.findIndex((c) => c.vendor === vendor && scoped(c));
          if (i < 0) return false;
          modelConnections.splice(i, 1);
          return true;
        },
        async listAgentConnections() {
          const own = new Set(agents.filter(scoped).map((a) => a.id));
          return agentConnections.filter((k) => own.has(k.agentId));
        },
        async setAgentConnections(agentId, connectionIds) {
          if (!agents.some((a) => a.id === agentId && scoped(a))) return false;
          for (let i = agentConnections.length - 1; i >= 0; i -= 1)
            if (agentConnections[i]?.agentId === agentId) agentConnections.splice(i, 1);
          for (const connectionId of new Set(connectionIds)) agentConnections.push({ agentId, connectionId });
          return true;
        },
        async listAttentionRuns(since, limit) {
          return runs
            .filter((r, i) => {
              if (!scoped(r)) return false;
              if (r.status === "awaiting_approval") return true;
              const mine =
                (r.requesterChain[0]?.kind === "person" && r.requesterChain[0].id === ctx.userId) ||
                responsibleOf(agents.find((a) => a.id === r.agentId)) === ctx.userId;
              const check =
                r.status === "completed" &&
                r.closing === "needs_review" &&
                (r.routineId !== null || (r.review !== null && r.review.outcome !== "approved"));
              return (
                mine &&
                r.purpose === "task" &&
                r.parentRunId === null &&
                r.createdAt >= since &&
                (check || r.status === "escalated" || r.status === "failed") &&
                !attentionSeen.has(`${ctx.userId}|${r.id}`) &&
                (r.conversationId === null || !runs.slice(i + 1).some((x) => x.conversationId === r.conversationId))
              );
            })
            .reverse()
            .sort((a, b) => Number(b.status === "awaiting_approval") - Number(a.status === "awaiting_approval"))
            .slice(0, limit)
            .map((r) => ({ run: toRunRecord(r), agentName: agents.find((a) => a.id === r.agentId)?.name ?? "" }));
        },
        async markAttentionSeen(runId) {
          if (!runs.some((r) => r.id === runId && scoped(r))) return false;
          attentionSeen.add(`${ctx.userId}|${runId}`);
          return true;
        },
        async mapProposals() {
          const open = [...mapFacts, ...mapLinks].filter((x) => scoped(x) && x.status === "proposed");
          const times = open.map((x) => x.createdAt.getTime());
          return { count: open.length, oldest: times.length === 0 ? null : new Date(Math.min(...times)) };
        },
        async listRunsRequestedBy(userId, limit) {
          return runs
            .filter((r) => scoped(r) && r.requesterChain[0]?.kind === "person" && r.requesterChain[0]?.id === userId)
            .slice(-limit)
            .reverse()
            .map((r) => ({
              run: toRunRecord(r),
              agentName: agents.find((a) => a.id === r.agentId)?.name ?? "",
              hasReceipt: runEvents.some((e) => e.runId === r.id && e.kind === "receipt"),
            }));
        },
        async listAgentStats() {
          return agents.filter(scoped).map((a) => {
            const own = runs.filter((r) => r.agentId === a.id);
            const last = own.at(-1);
            return {
              agentId: a.id,
              memberId: a.memberId,
              name: a.name,
              responsibleUserId: responsibleOf(a),
              total: own.length,
              delivered: own.filter((r) => r.status === "completed").length,
              failed: own.filter((r) => r.status === "failed").length,
              escalated: own.filter((r) => r.status === "escalated").length,
              active: own.filter((r) => r.status === "queued" || r.status === "running").length,
              waiting: own.filter((r) => r.status === "awaiting_approval").length,
              spentMicros: own.reduce((n, r) => n + r.spentMicros, 0),
              lastStatus: last?.status ?? null,
              lastRunAt: last?.createdAt ?? null,
            };
          });
        },
        async listMemberActivity() {
          const today = new Date(now());
          today.setUTCHours(0, 0, 0, 0);
          const here = runs.filter(scoped);
          const agentRows = agents.filter(scoped).flatMap((a) => {
            if (a.memberId === null) return [];
            const own = here.filter((r) => r.agentId === a.id);
            return {
              memberId: a.memberId,
              kind: "agent" as const,
              agentId: a.id,
              current: own.filter((r) => r.status === "running").at(-1)?.input ?? null,
              inProgress: own.filter((r) => r.status === "queued" || r.status === "running").length,
              waiting: own.filter((r) => r.status === "awaiting_approval").length,
              deliveredToday: own.filter(
                (r) => r.status === "completed" && (r.finishedAt?.getTime() ?? 0) >= today.getTime(),
              ).length,
            };
          });
          const people = members
            .filter((m) => m.kind === "person" && m.organizationId === ctx.organizationId)
            .map((m) => {
              const mine = here.filter((r) => r.requesterChain[0]?.id === m.userId);
              const active = mine.filter((r) => r.status === "queued" || r.status === "running");
              return {
                memberId: m.id,
                kind: "person" as const,
                agentId: null,
                current: active.at(-1)?.input ?? null,
                inProgress: active.length,
                waiting: mine.filter((r) => r.status === "awaiting_approval" || r.status === "escalated").length,
                deliveredToday: mine.filter(
                  (r) => r.status === "completed" && (r.finishedAt?.getTime() ?? 0) >= today.getTime(),
                ).length,
              };
            });
          return [...agentRows, ...people];
        },
        async insertRun(input) {
          if (!agents.some((a) => a.id === input.agentId && scoped(a))) return null;
          const conversationId = input.conversationId ?? null;
          if (conversationId !== null && !conversations.some((c) => c.id === conversationId && scoped(c))) return null;
          const run = newRun({
            scope: { organizationId: ctx.organizationId, workspaceId: ctx.workspaceId, environment: ctx.environment },
            agentId: input.agentId,
            input: input.input,
            createdBy: ctx.userId,
            conversationId,
            parentRunId: null,
            requesterChain: [{ kind: "person", id: ctx.userId }],
            budgetMicros: input.budgetMicros,
            doneWhen: input.doneWhen,
            routineId: input.routineId ?? null,
            ...(input.purpose === undefined ? {} : { purpose: input.purpose }),
          });
          return toRunRecord(run);
        },
        async insertTaskRequest({ runId, ...request }) {
          const { previousRunId } = request;
          if (previousRunId !== null && [...taskRequests.values()].some((r) => r.previousRunId === previousRunId))
            return false;
          taskRequests.set(runId, request);
          return true;
        },
        async getTaskRequest(runId) {
          return runs.some((r) => r.id === runId && scoped(r)) ? (taskRequests.get(runId) ?? null) : null;
        },
        async listParts(runId) {
          return runs.filter((r) => scoped(r) && r.parentRunId === runId && r.parentCallId !== null).map(toRunRecord);
        },
        async listRuns(limit) {
          return runs.filter(scoped).slice(-limit).reverse().map(toRunRecord);
        },
        async listMiniApps() {
          return miniApps
            .filter((a) => scoped(a) && !a.deleted)
            .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
            .map(toMiniApp);
        },
        async getMiniApp(id) {
          const a = miniApps.find((x) => x.id === id && scoped(x) && !x.deleted);
          if (a === undefined) return null;
          return {
            app: toMiniApp(a),
            versions: miniAppVersions
              .filter((v) => v.appId === id)
              .map(({ appId: _a, ...v }) => v)
              .sort((x, y) => x.version - y.version),
            publications: publications
              .filter((p) => p.appId === id)
              .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())
              .map(toPublication),
          };
        },
        async approveMiniApp(id, capabilities) {
          const index = miniApps.findIndex((x) => x.id === id && scoped(x) && !x.deleted);
          const a = miniApps[index];
          if (a === undefined) return null;
          miniApps[index] = { ...a, approvedCapabilities: [...capabilities], approvedBy: ctx.userId, updatedAt: now() };
          return toMiniApp(miniApps[index] as StoredApp);
        },
        async listMiniAppData(appId) {
          if (!miniApps.some((x) => x.id === appId && scoped(x))) return [];
          return miniAppData.filter((d) => d.appId === appId).map(({ appId: _a, ...d }) => d);
        },
        async insertMiniAppData(appId, data) {
          if (!miniApps.some((x) => x.id === appId && scoped(x))) throw new Error("mini app fora do tenant");
          const row = {
            id: nextId(),
            appId,
            data: { ...data },
            createdBy: ctx.userId,
            publicationId: null,
            createdAt: now(),
          };
          miniAppData.push(row);
          const { appId: _a, ...visible } = row;
          return visible;
        },
        async insertPublication(input) {
          const p = {
            id: nextId(),
            appId: input.appId,
            version: input.version,
            token: input.token,
            expiresAt: input.expiresAt,
            status: "pending" as const,
            requestedBy: ctx.userId,
            decidedBy: null,
            decidedAt: null,
            findings: [...input.findings],
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          publications.push(p);
          return toPublication(p);
        },
        async getPublication(id) {
          const p = publications.find((x) => x.id === id && scoped(x));
          return p === undefined ? null : toPublication(p);
        },
        async setPublicationStatus(id, status) {
          const index = publications.findIndex((x) => x.id === id && scoped(x));
          const p = publications[index];
          if (p === undefined) return null;
          publications[index] = { ...p, status, decidedBy: ctx.userId, decidedAt: now() };
          return toPublication(publications[index] as Publication & RunScope);
        },
        async listArtifacts() {
          return artifacts
            .filter((a) => scoped(a) && !a.deleted)
            .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
            .map(toArtifact);
        },
        async getArtifact(id) {
          const a = artifacts.find((x) => x.id === id && scoped(x) && !x.deleted);
          if (a === undefined) return null;
          return {
            artifact: toArtifact(a),
            versions: artifactVersions
              .filter((v) => v.artifactId === id)
              .map(({ artifactId: _a, ...v }) => v)
              .sort((x, y) => x.version - y.version),
            comments: artifactComments.filter((c) => c.artifactId === id).map(({ artifactId: _a, ...c }) => c),
          };
        },
        async insertArtifactComment(input) {
          const comment = {
            id: nextId(),
            artifactId: input.artifactId,
            version: input.version,
            excerpt: input.excerpt,
            body: input.body,
            createdBy: ctx.userId,
            status: "open" as const,
            appliedVersion: null,
            runId: input.runId,
            createdAt: now(),
          };
          artifactComments.push(comment);
          const { artifactId: _a, ...visible } = comment;
          return visible;
        },
        async listSkills() {
          return skills
            .filter((s) => scoped(s) && !s.deleted)
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, deleted: _d, createdBy: _c, ...s }) => ({
              ...s,
              agentIds: agentSkills.filter((k) => k.skillId === s.id && k.enabled).map((k) => k.agentId),
            }));
        },
        async insertSkill(input) {
          const skill = {
            ...input,
            id: nextId(),
            createdAt: now(),
            agentIds: [],
            createdBy: ctx.userId,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
            deleted: false,
          };
          skills.push(skill);
          return { ...input, id: skill.id, createdAt: skill.createdAt, agentIds: [] };
        },
        async setSkillStatus(id, status) {
          const i = skills.findIndex((s) => s.id === id && scoped(s));
          const s = skills[i];
          if (s !== undefined) skills[i] = { ...s, status };
        },
        async setAgentSkill(agentId, skillId, enabled) {
          const found = agentSkills.find((k) => k.agentId === agentId && k.skillId === skillId);
          if (found !== undefined) found.enabled = enabled;
          else agentSkills.push({ agentId, skillId, enabled });
        },
        async deleteSkill(id) {
          const i = skills.findIndex((s) => s.id === id && scoped(s) && !s.deleted);
          const s = skills[i];
          if (s === undefined) return false;
          skills[i] = { ...s, deleted: true };
          return true;
        },
        async listUsage(since) {
          return runs
            .filter((r) => scoped(r) && r.createdAt >= since)
            .map((r) => {
              let inputTokens = 0;
              let outputTokens = 0;
              for (const e of runEvents) {
                if (e.runId !== r.id || e.kind !== "model_turn") continue;
                const usage = (e.data as { usage?: { inputTokens?: number; outputTokens?: number } }).usage;
                inputTokens += usage?.inputTokens ?? 0;
                outputTokens += usage?.outputTokens ?? 0;
              }
              return {
                runId: r.id,
                agentId: r.agentId,
                status: r.status,
                closing: r.closing,
                spentMicros: r.spentMicros,
                inputTokens,
                outputTokens,
                createdAt: r.createdAt,
              };
            });
        },
        async listModelUsage(since) {
          const rows = new Map<string, ModelUsageRow>();
          for (const r of runs) {
            if (!scoped(r) || r.createdAt < since) continue;
            for (const e of runEvents) {
              if (e.runId !== r.id || e.kind !== "model_turn") continue;
              const data = e.data as { usage?: Partial<TurnUsage>; requested?: string; model?: string };
              const model = data.requested ?? null;
              const answered = data.model ?? null;
              const key = JSON.stringify([r.id, model, answered]);
              const old = rows.get(key);
              rows.set(key, {
                runId: r.id,
                agentId: r.agentId,
                model,
                answered,
                turns: (old?.turns ?? 0) + 1,
                inputTokens: (old?.inputTokens ?? 0) + (data.usage?.inputTokens ?? 0),
                outputTokens: (old?.outputTokens ?? 0) + (data.usage?.outputTokens ?? 0),
                spentMicros: (old?.spentMicros ?? 0) + (data.usage?.costMicros ?? 0),
              });
            }
          }
          return [...rows.values()];
        },
        async listReviews(since) {
          return runs
            .filter((r) => scoped(r) && r.createdAt >= since)
            .flatMap((r) =>
              runEvents
                .filter((e) => e.runId === r.id && e.kind === "review")
                .map((e) => ({ ...(e.data as CrossReview), runId: r.id, agentId: r.agentId })),
            );
        },
        async listRoiBaselines() {
          const prefix = `${scopeKey(ctx)}|`;
          return [...baselines.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v);
        },
        async setRoiBaseline(input) {
          baselines.set(`${scopeKey(ctx)}|${input.area}`, input);
        },
        async listRoutines() {
          return routines.filter((r) => scoped(r) && !r.deleted).map(toRoutine);
        },
        async insertRoutine(input) {
          if (!agents.some((a) => a.id === input.agentId && scoped(a))) return null;
          const routine = {
            id: nextId(),
            ...input,
            purpose: input.purpose ?? ("task" as const),
            paused: false,
            createdBy: ctx.userId,
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
            deleted: false,
          };
          routines.push(routine);
          return toRoutine(routine);
        },
        async updateRoutine(id, patch) {
          const i = routines.findIndex((r) => r.id === id && scoped(r) && !r.deleted);
          const r = routines[i];
          if (r !== undefined) routines[i] = { ...r, ...patch };
        },
        async deleteRoutine(id) {
          const i = routines.findIndex((r) => r.id === id && scoped(r));
          const r = routines[i];
          if (r !== undefined) routines[i] = { ...r, deleted: true };
        },
        async listFiles(filter) {
          const q = filter.query?.toLowerCase() ?? null;
          return files
            .filter(
              (f) =>
                scoped(f) &&
                !f.deleted &&
                (filter.agentId === null || f.agentId === filter.agentId) &&
                (q === null || f.name.toLowerCase().includes(q) || f.content.toLowerCase().includes(q)),
            )
            .reverse()
            .map(toFileMeta);
        },
        async getFile(id) {
          const f = files.find((x) => x.id === id && scoped(x) && !x.deleted);
          return f === undefined ? null : { ...toFileMeta(f), content: f.content };
        },
        async deleteFile(id) {
          const i = files.findIndex((x) => x.id === id && scoped(x) && !x.deleted);
          const f = files[i];
          if (f === undefined) return false;
          files[i] = { ...f, deleted: true };
          return true;
        },
        async listMapEntities() {
          return mapEntities.filter(scoped).map(stripScope);
        },
        async listMapFacts() {
          return mapFacts.filter(scoped).map(stripScope);
        },
        async listMapLinks() {
          return mapLinks.filter(scoped).map(stripScope);
        },
        async upsertMapEntity(kind, name) {
          return stripScope(
            upsertEntity(
              { organizationId: ctx.organizationId, workspaceId: ctx.workspaceId, environment: ctx.environment },
              kind,
              name,
            ),
          );
        },
        async insertMapFact(entityId, text) {
          if (!mapEntities.some((e) => e.id === entityId && scoped(e))) return null;
          const fact = {
            id: nextId(),
            entityId,
            text,
            status: "accepted" as const,
            sourceKind: "person" as const,
            sourceId: ctx.userId,
            runId: null,
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          mapFacts.push(fact);
          return stripScope(fact);
        },
        async insertMapLink(fromId, toId, relation) {
          const here = (id: string) => mapEntities.some((e) => e.id === id && scoped(e));
          if (!here(fromId) || !here(toId)) return null;
          const same = mapLinks.findIndex((l) => l.fromId === fromId && l.toId === toId && l.relation === relation);
          const old = mapLinks[same];
          if (old !== undefined && old.status !== "withdrawn") return "duplicate";
          // A fonte que sustentava a ligação saiu; agora quem afirma é a pessoa.
          if (old !== undefined) {
            const back = {
              ...old,
              status: "accepted" as const,
              sourceKind: "person" as const,
              sourceId: ctx.userId,
              runId: null,
              createdAt: now(),
            };
            mapLinks[same] = back;
            return stripScope(back);
          }
          const link = {
            id: nextId(),
            fromId,
            toId,
            relation,
            status: "accepted" as const,
            sourceKind: "person" as const,
            sourceId: ctx.userId,
            runId: null,
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          mapLinks.push(link);
          return stripScope(link);
        },
        async decideMapItem(kind, id, decision) {
          const list: (MapReceipt & RunScope & { id: string })[] = kind === "fact" ? mapFacts : mapLinks;
          const i = list.findIndex((x) => x.id === id && scoped(x) && x.status === "proposed");
          const item = list[i];
          if (item === undefined) return false;
          list[i] = { ...item, status: decision };
          return true;
        },
        async getAgentDefaults() {
          return (
            agentDefaults.get(scopeKey(ctx)) ?? {
              area: "atendimento",
              runBudgetMicros: null,
              modelTeam: "balanced",
              reviewDeliveries: false,
              updatedAt: null,
            }
          );
        },
        async setAgentDefaults(input) {
          const saved = { ...input, updatedAt: now() };
          agentDefaults.set(scopeKey(ctx), saved);
          return saved;
        },
        async setAgentRunBudget(agentId, runBudgetMicros) {
          const i = agents.findIndex((a) => a.id === agentId && scoped(a));
          const a = agents[i];
          if (a === undefined) return false;
          agents[i] = { ...a, runBudgetMicros };
          return true;
        },
        async listMemories(filter) {
          const q = filter.query?.toLowerCase() ?? null;
          return memories
            .filter(
              (m) =>
                scoped(m) &&
                !m.deleted &&
                (filter.agentId === null || m.agentId === filter.agentId) &&
                (q === null || m.content.toLowerCase().includes(q)),
            )
            .reverse()
            .map(toMemory);
        },
        async insertMemory(agentId, content) {
          if (!agents.some((a) => a.id === agentId && scoped(a))) return null;
          const at = now();
          const memory = {
            id: nextId(),
            agentId,
            content,
            source: "person" as const,
            pinned: false,
            createdBy: ctx.userId,
            createdAt: at,
            updatedAt: at,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
            deleted: false,
          };
          memories.push(memory);
          return toMemory(memory);
        },
        async updateMemory(id, content) {
          const i = memories.findIndex((m) => m.id === id && scoped(m) && !m.deleted);
          const m = memories[i];
          if (m === undefined) return null;
          memories[i] = { ...m, content, updatedAt: now() };
          return toMemory(memories[i] ?? m);
        },
        async pinMemory(id, pinned, max) {
          const i = memories.findIndex((m) => m.id === id && scoped(m) && !m.deleted);
          const m = memories[i];
          if (m === undefined) return null;
          const others = memories.filter((x) => x.agentId === m.agentId && x.id !== id && x.pinned && !x.deleted);
          if (pinned && others.reduce((n, x) => n + x.content.length, m.content.length) > max) return "full";
          memories[i] = { ...m, pinned };
          return toMemory(memories[i] ?? m);
        },
        async deleteMemory(id) {
          const i = memories.findIndex((m) => m.id === id && scoped(m) && !m.deleted);
          const m = memories[i];
          if (m === undefined) return false;
          memories[i] = { ...m, deleted: true };
          return true;
        },
        async forgetMemories(term) {
          const q = term.toLowerCase();
          let count = 0;
          memories.forEach((m, i) => {
            if (scoped(m) && !m.deleted && m.content.toLowerCase().includes(q)) {
              memories[i] = { ...m, deleted: true };
              count += 1;
            }
          });
          return count;
        },
        async listOrgTables() {
          return orgTables.filter(scoped).map(toTable);
        },
        async getOrgTable(id) {
          const t = orgTables.find((x) => x.id === id && scoped(x));
          return t === undefined ? null : toTable(t);
        },
        async insertOrgTable(input) {
          if (orgTables.some((x) => scoped(x) && x.name.toLowerCase() === input.name.toLowerCase()))
            return "name_taken";
          const t: StoredTable = {
            id: nextId(),
            name: input.name,
            columns: [...input.columns],
            ownerUserId: ctx.userId,
            createdAt: now(),
            grants: [],
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          orgTables.push(t);
          return toTable(t);
        },
        async updateOrgTableColumns(id, columns) {
          const i = orgTables.findIndex((x) => x.id === id && scoped(x));
          const t = orgTables[i];
          if (t !== undefined) orgTables[i] = { ...t, columns: [...columns] };
        },
        async setOrgTableGrant(tableId, teamId, access) {
          const i = orgTables.findIndex((x) => x.id === tableId && scoped(x));
          const t = orgTables[i];
          if (t === undefined) return;
          const others = t.grants.filter((g) => g.teamId !== teamId);
          orgTables[i] = { ...t, grants: access === null ? others : [...others, { teamId, access }] };
        },
        async listOrgTableRows(tableId) {
          return tableRows.filter((r) => r.tableId === tableId && !r.deleted && tableHere(tableId)).map(toRow);
        },
        async insertOrgTableRow(tableId, data) {
          const at = now();
          const row: StoredRow = {
            id: nextId(),
            tableId,
            data: { ...data },
            version: 1,
            createdByKind: "person",
            createdBy: ctx.userId,
            createdAt: at,
            updatedAt: at,
            deleted: false,
          };
          tableRows.push(row);
          rowVersions.push({ rowId: row.id, version: 1, data: row.data, deleted: false });
          return toRow(row);
        },
        async updateOrgTableRow(tableId, rowId, data) {
          const i = tableRows.findIndex(
            (r) => r.id === rowId && r.tableId === tableId && !r.deleted && tableHere(tableId),
          );
          const r = tableRows[i];
          if (r === undefined) return null;
          const next = { ...r, data: { ...r.data, ...data }, version: r.version + 1, updatedAt: now() };
          tableRows[i] = next;
          rowVersions.push({ rowId, version: next.version, data: next.data, deleted: false });
          return toRow(next);
        },
        async deleteOrgTableRow(tableId, rowId) {
          const i = tableRows.findIndex(
            (r) => r.id === rowId && r.tableId === tableId && !r.deleted && tableHere(tableId),
          );
          const r = tableRows[i];
          if (r === undefined) return false;
          tableRows[i] = { ...r, deleted: true, version: r.version + 1, updatedAt: now() };
          rowVersions.push({ rowId, version: r.version + 1, data: r.data, deleted: true });
          return true;
        },
        async listTableHistory(tableId) {
          return pendingAudit
            .filter((e) => scoped(e) && e.targetType === "org_table" && e.targetId === tableId)
            .sort((a, b) => b.at.getTime() - a.at.getTime())
            .slice(0, 100)
            .map((e) => ({
              actorId: e.actorId,
              actorKind: e.actorKind,
              action: e.action,
              at: e.at,
              data: e.data ?? {},
            }));
        },
        async listMyTeamIds() {
          const member = memberOf(ctx.userId, ctx.organizationId);
          return member === undefined ? [] : teamsOf(member.id);
        },
        async hasTeam(teamId) {
          return teams.some((t) => t.id === teamId && t.organizationId === ctx.organizationId);
        },
        async listLiveRuns(since) {
          const here = runs.filter(scoped);
          const latest = new Set(
            agents.filter(scoped).flatMap((a) =>
              here
                .filter((r) => r.agentId === a.id)
                .slice(-1)
                .map((r) => r.id),
            ),
          );
          return here
            .filter(
              (r) =>
                r.status === "queued" ||
                r.status === "running" ||
                r.status === "awaiting_approval" ||
                r.createdAt >= since ||
                (r.finishedAt !== null && r.finishedAt >= since) ||
                latest.has(r.id),
            )
            .map(toRunRecord);
        },
        async listPersonNames() {
          return members
            .filter((m) => m.kind === "person" && m.organizationId === ctx.organizationId && m.userId !== null)
            .map((m) => ({ userId: m.userId ?? "", name: m.name }));
        },
        async getRun(id): Promise<RunDetail | null> {
          const r = runs.find((x) => x.id === id && scoped(x));
          if (r === undefined) return null;
          return {
            ...toRunRecord(r),
            events: runEvents
              .filter((e) => e.runId === id)
              .map((e) => ({ seq: e.seq, kind: e.kind, data: e.data, at: e.at })),
          };
        },
        async requestCancel(id) {
          const index = runs.findIndex((x) => x.id === id && scoped(x));
          if (index < 0) return false;
          cancelRun(id);
          return true;
        },
        async listApprovals() {
          return approvals
            .filter((a) => scoped(a) && a.status === "pending" && runs[runBy(a.runId)]?.status === "awaiting_approval")
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, ...a }) => a);
        },
        async decideApproval(id, decision) {
          const index = approvals.findIndex((a) => a.id === id && scoped(a));
          const a = approvals[index];
          if (a === undefined) return "not_found";
          if (a.status !== "pending") return "already_decided";
          const decided = { ...a, status: decision, decidedBy: ctx.userId, decidedAt: now() };
          approvals[index] = decided;
          // Como o gatilho do banco: evento no diário e a execução de volta à fila.
          pushEvent(a.runId, "approval", {
            approvalId: a.id,
            callId: a.callId,
            decision,
            decidedBy: ctx.userId,
            decidedAt: decided.decidedAt.toISOString(),
          });
          const runIndex = runBy(a.runId);
          const r = runs[runIndex];
          if (r !== undefined && r.status === "awaiting_approval") runs[runIndex] = { ...r, status: "queued" };
          return "ok";
        },
        async listConversations(agentId) {
          return conversations
            .filter((c) => scoped(c) && (agentId === null || c.agentId === agentId))
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, ...c }) => c)
            .reverse();
        },
        async insertConversation(input) {
          if (!agents.some((a) => a.id === input.agentId && scoped(a))) return null;
          const conversation = {
            id: nextId(),
            agentId: input.agentId,
            title: input.title,
            delivery: input.delivery,
            createdBy: ctx.userId,
            createdAt: now(),
            handledBy: null,
            handledSince: null,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          conversations.push(conversation);
          const { organizationId: _o, workspaceId: _w, environment: _e, ...visible } = conversation;
          return visible;
        },
        async getConversation(id) {
          const c = conversations.find((x) => x.id === id && scoped(x));
          if (c === undefined) return null;
          const { organizationId: _o, workspaceId: _w, environment: _e, ...visible } = c;
          return visible;
        },
        async listConversationRuns(conversationId) {
          return runs.filter((r) => scoped(r) && r.conversationId === conversationId).map(toRunRecord);
        },
        async listQueue(conversationId) {
          return queue
            .filter(
              (m) =>
                scoped(m) &&
                m.conversationId === conversationId &&
                (m.status === "queued" || m.status === "steer_pending"),
            )
            .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime())
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, ...m }) => m);
        },
        async activeConversationRun(conversationId) {
          const r = runs.find((x) => scoped(x) && x.conversationId === conversationId && ACTIVE.includes(x.status));
          return r === undefined ? null : toRunRecord(r);
        },
        async insertQueuedMessage(input) {
          const last = Math.max(
            0,
            ...queue.filter((m) => m.conversationId === input.conversationId).map((m) => m.position),
          );
          const message = {
            id: nextId(),
            conversationId: input.conversationId,
            body: input.body,
            position: last + 1,
            kind: input.kind ?? ("inbound" as const),
            status: input.status,
            runId: input.runId,
            createdBy: ctx.userId,
            createdAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          queue.push(message);
          const { organizationId: _o, workspaceId: _w, environment: _e, ...visible } = message;
          return visible;
        },
        async listGalleryItems() {
          return structuredClone([...(seed.gallery ?? [])]) as GalleryItemRecord[];
        },
        async insertGalleryInstallation(input) {
          const r = {
            id: nextId(),
            ...input,
            installedBy: ctx.userId,
            installedAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          installations.push(r);
          return unscope(r);
        },
        async listGalleryInstallations() {
          return installations.filter(scoped).map(unscope).reverse();
        },
        async listMcpConnections() {
          return mcpConnections.filter(scoped).map(unscope).reverse();
        },
        async insertMcpConnection(input) {
          const c = {
            id: nextId(),
            name: input.name,
            url: input.url,
            status: "connecting" as const,
            authSealed: null,
            pendingSealed: null,
            lastError: null,
            checkedAt: null,
            createdAt: now(),
            scope: input.scope,
            createdBy: ctx.userId,
            consecutiveFailures: 0,
            lastOkAt: null,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          mcpConnections.push(c);
          return unscope(c);
        },
        async getMcpConnection(id) {
          const c = mcpConnections.find((x) => x.id === id && scoped(x));
          return c === undefined ? null : unscope(c);
        },
        async updateMcpConnection(id, patch) {
          const index = mcpConnections.findIndex((x) => x.id === id && scoped(x));
          const c = mcpConnections[index];
          if (c !== undefined) mcpConnections[index] = { ...c, ...patch };
        },
        async listMcpTools(connectionId) {
          return mcpTools
            .filter((t) => scoped(t) && (connectionId === null || t.connectionId === connectionId))
            .map(unscope);
        },
        async getMcpTool(id) {
          const t = mcpTools.find((x) => x.id === id && scoped(x));
          return t === undefined ? null : unscope(t);
        },
        async insertMcpTool(input) {
          const t = {
            id: nextId(),
            ...input,
            status: "active" as const,
            pendingDefinition: null,
            pendingHash: null,
            updatedAt: now(),
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          mcpTools.push(t);
          return unscope(t);
        },
        async updateMcpTool(id, patch) {
          const index = mcpTools.findIndex((x) => x.id === id && scoped(x));
          const t = mcpTools[index];
          if (t !== undefined) mcpTools[index] = { ...t, ...patch, updatedAt: now() };
        },
        async listExchanges(conversationId) {
          return queue
            .filter(
              (m) => scoped(m) && m.conversationId === conversationId && (m.status === "held" || m.status === "sent"),
            )
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, ...m }) => m);
        },
        async listInbox() {
          return conversations
            .filter(scoped)
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, ...conversation }) => {
              const own = runs.filter((r) => r.conversationId === conversation.id);
              const last = own.at(-1);
              const messages = queue.filter((m) => m.conversationId === conversation.id);
              const times = [
                conversation.createdAt,
                ...own.map((r) => r.createdAt),
                ...messages.map((m) => m.createdAt),
              ];
              return {
                conversation,
                lastRun: last === undefined ? null : toRunRecord(last),
                waiting: messages.filter((m) => m.status === "held" || m.status === "queued").length,
                lastActivityAt: new Date(Math.max(...times.map((d) => d.getTime()))),
              };
            })
            .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
        },
        async setConversationHandler(id, handledBy) {
          const index = conversations.findIndex((c) => c.id === id && scoped(c));
          const c = conversations[index];
          if (c === undefined) return "not_found";
          // Como a guarda do banco: só a pessoa do contexto assume conversa livre, e só quem assumiu devolve.
          if (handledBy !== null && (c.handledBy !== null || handledBy !== ctx.userId)) return "conflict";
          if (handledBy === null && c.handledBy !== ctx.userId) return "conflict";
          conversations[index] = { ...c, handledBy, handledSince: handledBy === null ? null : now() };
          return "ok";
        },
        async getQueuedMessage(id) {
          const m = queue.find((x) => x.id === id && scoped(x));
          if (m === undefined) return null;
          const { organizationId: _o, workspaceId: _w, environment: _e, ...visible } = m;
          return visible;
        },
        async updateQueuedMessage(id, patch) {
          const index = queue.findIndex((x) => x.id === id && scoped(x));
          const m = queue[index];
          if (m === undefined || m.status !== "queued") return false;
          queue[index] = { ...m, ...patch };
          return true;
        },
        async listWebhookEndpoints() {
          return endpoints
            .filter(scoped)
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, secretSealed: _s, ...e }) => e)
            .reverse();
        },
        async insertWebhookEndpoint(input) {
          const endpoint = {
            id: nextId(),
            url: input.url,
            events: [...input.events],
            active: true,
            createdAt: now(),
            secretSealed: input.secretSealed,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
            environment: ctx.environment,
          };
          endpoints.push(endpoint);
          const { organizationId: _o, workspaceId: _w, environment: _e, secretSealed: _s, ...visible } = endpoint;
          return visible;
        },
        async deleteWebhookEndpoint(id) {
          const index = endpoints.findIndex((e) => e.id === id && scoped(e));
          if (index < 0) return false;
          endpoints.splice(index, 1);
          for (let i = deliveries.length - 1; i >= 0; i -= 1)
            if (deliveries[i]?.endpointId === id) deliveries.splice(i, 1);
          return true;
        },
        async listWebhookDeliveries(limit) {
          return deliveries
            .filter(scoped)
            .slice(-limit)
            .reverse()
            .map(({ organizationId: _o, workspaceId: _w, environment: _e, payload: _p, nextAttemptAt: _n, ...d }) => d);
        },
        async redeliverWebhook(id) {
          const index = deliveries.findIndex((d) => d.id === id && scoped(d));
          const d = deliveries[index];
          if (d === undefined) return false;
          deliveries[index] = { ...d, status: "pending", nextAttemptAt: now().getTime() };
          return true;
        },
        async enqueueWebhookEvent(input) {
          const eventId = globalThis.crypto.randomUUID();
          const createdAt = now();
          for (const e of endpoints.filter((x) => scoped(x) && x.active && x.events.includes(input.type))) {
            deliveries.push({
              id: nextId(),
              endpointId: e.id,
              eventId,
              eventType: input.type,
              status: "pending",
              attempts: 0,
              lastStatusCode: null,
              lastError: null,
              createdAt,
              deliveredAt: null,
              payload: JSON.parse(JSON.stringify({ id: eventId, type: input.type, createdAt, data: input.data })),
              nextAttemptAt: createdAt.getTime(),
              organizationId: ctx.organizationId,
              workspaceId: ctx.workspaceId,
              environment: ctx.environment,
            });
          }
        },
        async listApiKeys() {
          return apiKeys
            .filter(
              (k) =>
                k.organizationId === ctx.organizationId &&
                k.workspaceId === ctx.workspaceId &&
                k.environment === ctx.environment,
            )
            .map(({ secretHash: _h, organizationId: _o, workspaceId: _w, ...k }) => k)
            .reverse();
        },
        async insertApiKey(input) {
          const key = {
            id: nextId(),
            name: input.name,
            prefix: input.prefix,
            scopes: [...input.scopes],
            environment: ctx.environment,
            createdBy: ctx.userId,
            createdAt: now(),
            lastUsedAt: null,
            revokedAt: null,
            secretHash: input.secretHash,
            organizationId: ctx.organizationId,
            workspaceId: ctx.workspaceId,
          };
          apiKeys.push(key);
          const { secretHash: _h, organizationId: _o, workspaceId: _w, ...visible } = key;
          return visible;
        },
        async revokeApiKey(id) {
          const index = apiKeys.findIndex(
            (k) =>
              k.id === id &&
              k.workspaceId === ctx.workspaceId &&
              k.environment === ctx.environment &&
              k.revokedAt === null,
          );
          const key = apiKeys[index];
          if (key === undefined) return false;
          apiKeys[index] = { ...key, revokedAt: now() };
          return true;
        },
        async idempotencyBegin(input) {
          const id = `${input.apiKeyId}:${input.key}`;
          const found = idempotency.get(id);
          if (found === undefined) {
            idempotency.set(id, { requestHash: input.requestHash, status: null, body: null });
            return { state: "new" };
          }
          if (found.requestHash !== input.requestHash) return { state: "conflict" };
          if (found.status === null) return { state: "pending" };
          return { state: "replay", status: found.status, body: found.body };
        },
        async idempotencyFinish(input) {
          const id = `${input.apiKeyId}:${input.key}`;
          const found = idempotency.get(id);
          if (found !== undefined) idempotency.set(id, { ...found, status: input.status, body: input.body });
        },
        async idempotencyAbandon(input) {
          idempotency.delete(`${input.apiKeyId}:${input.key}`);
        },
        async chargeCredits(input) {
          const account = accountOf(ctx.organizationId);
          const cost = RATES[input.resource] * input.units;
          if (balanceOf(ctx.organizationId, account.cycleStart) < cost) return "exhausted";
          post(ctx.organizationId, account.cycleStart, {
            kind: "consume",
            amount: -cost,
            reason: input.resource,
            reference: input.reference,
            actorId: ctx.userId,
          });
          return "ok";
        },
        async refundCredits(input) {
          const original = ledger.find(
            (e) => e.organizationId === ctx.organizationId && e.reference === input.reference && e.kind === "consume",
          );
          if (original === undefined) return;
          post(ctx.organizationId, new Date(original.cycleStart), {
            kind: "refund",
            amount: -original.amount,
            reason: input.resource,
            reference: `refund:${input.reference}`,
            actorId: ctx.userId,
          });
        },
        async listNotes(limit) {
          return pendingNotes
            .map((note, order) => ({ note, order }))
            .filter(({ note }) => scoped(note) && seesAuthor(ctx, note.createdBy))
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
          const index = pendingNotes.findIndex((n) => n.id === id && scoped(n) && seesAuthor(ctx, n.createdBy));
          const current = pendingNotes[index];
          if (current === undefined) return null;
          const updated = { ...current, ...patch, updatedAt: now() };
          pendingNotes[index] = updated;
          return updated;
        },
        async deleteNote(id) {
          const index = pendingNotes.findIndex((n) => n.id === id && scoped(n) && seesAuthor(ctx, n.createdBy));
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
            data: ctx.origin === undefined ? entry.data : { ...entry.data, origin: ctx.origin },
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
