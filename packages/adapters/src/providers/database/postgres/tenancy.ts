import {
  AccessNameTaken,
  type AccessTx,
  type AgentArea,
  type AgentNote,
  type AgentRecord,
  type AgentTable,
  type AgentTableRows,
  type ApiKeyRecord,
  type ArtifactComment,
  type ArtifactKind,
  type ArtifactRecord,
  type ArtifactWriteResult,
  type Assignment,
  type AssignmentScope,
  type AuditRecord,
  type Autonomy,
  type ChainLink,
  type Closing,
  type ConductFinding,
  type ConductRule,
  type ConversationRecord,
  type CrossReview,
  type Department,
  type DirectoryTx,
  type DoneWhen,
  type EntityKind,
  type EnvironmentName,
  type Escalation,
  type Evidence,
  type FileMeta,
  type Finding,
  type GalleryInstallationRecord,
  type GalleryVersionRecord,
  type Grants,
  type Identity,
  type IdentityResolver,
  type JobFunction,
  type JournalEvent,
  LeaseLost,
  type MapProposeResult,
  type MapReceipt,
  type McpConnectionRecord,
  type McpToolDefinition,
  type McpToolRecord,
  type MemoryRecord,
  type MiniAppData,
  type MiniAppRecord,
  type MiniAppWriteResult,
  type ModelConnectionRecord,
  type ModelTeam,
  type NoteRecord,
  type OffboardResult,
  type OrganizationProfile,
  type OrgTableRecord,
  type OrgTableRow,
  type PartResult,
  type Permission,
  ProxyNameTaken,
  type ProxyProfileRecord,
  type Publication,
  type PublicationStatus,
  type QueuedMessageRecord,
  type Reach,
  type RememberResult,
  type RoleRef,
  type RoutineKind,
  type RoutineRecord,
  type RunPurpose,
  type RunRecord,
  type RunResources,
  type RunStatus,
  type ServedModel,
  type SkillBadge,
  type SkillRecord,
  type SkillSourceKind,
  type SkillStatus,
  type StaffRole,
  type StoredFile,
  sha256Hex,
  type TableColumn,
  type TableInsertResult,
  type TableUpdateResult,
  type TeamMate,
  type TenancyStore,
  type TenantContext,
  type TenantTx,
  type WorkKind,
} from "@wwa/core";
import pg from "pg";
import { billingOps } from "./billing.ts";
import { brainOps, brainRuns } from "./brain.ts";
import { clientOps, createClientStore } from "./clients.ts";
import { conductOps } from "./conduct.ts";
import { signalOps, signalRuns } from "./signals.ts";
import { workflowOps, workflowQueue } from "./workflows.ts";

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

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  environment: EnvironmentName;
  created_by: string;
  created_at: Date;
  last_used_at: Date | null;
  revoked_at: Date | null;
}

const API_KEY_COLUMNS = "id, name, prefix, scopes, environment, created_by, created_at, last_used_at, revoked_at";

const toApiKey = (r: ApiKeyRow): ApiKeyRecord => ({
  id: r.id,
  name: r.name,
  prefix: r.prefix,
  scopes: r.scopes,
  environment: r.environment,
  createdBy: r.created_by,
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
  revokedAt: r.revoked_at,
});

interface AgentRow {
  id: string;
  name: string;
  instructions: string;
  model: string;
  max_concurrency: number;
  member_id: string | null;
  area: AgentArea;
  run_budget_micros: string | null;
  work: WorkKind | null;
  autonomy: Autonomy;
  review_deliveries: boolean;
  paused_at: Date | null;
  created_at: Date;
}
const AGENT_COLUMNS =
  "id, name, instructions, model, max_concurrency, member_id, area, run_budget_micros, work, autonomy, review_deliveries, paused_at, created_at";
interface ModelConnectionDb {
  id: string;
  vendor: string;
  key_sealed: string;
  key_hint: string;
  models: ServedModel[];
  checked_at: Date;
  created_by: string;
  created_at: Date;
}
const MODEL_CONNECTION_COLUMNS = "id, vendor, key_sealed, key_hint, models, checked_at, created_by, created_at";
const toModelConnection = (r: ModelConnectionDb): ModelConnectionRecord => ({
  id: r.id,
  vendor: r.vendor,
  keySealed: r.key_sealed,
  keyHint: r.key_hint,
  models: r.models,
  checkedAt: r.checked_at,
  createdBy: r.created_by,
  createdAt: r.created_at,
});
interface ArtifactDb {
  id: string;
  agent_id: string;
  run_id: string | null;
  kind: ArtifactKind;
  title: string;
  current_version: number;
  created_at: Date;
  updated_at: Date;
}
const MINI_APP_COLUMNS =
  "id, agent_id, run_id, title, current_version, approved_capabilities, approved_by, created_at, updated_at";
type MiniAppDb = {
  id: string;
  agent_id: string;
  run_id: string | null;
  title: string;
  current_version: number;
  approved_capabilities: string[] | null;
  approved_by: string | null;
  created_at: Date;
  updated_at: Date;
};
const toMiniApp = (r: MiniAppDb): MiniAppRecord => ({
  id: r.id,
  agentId: r.agent_id,
  runId: r.run_id,
  title: r.title,
  currentVersion: r.current_version,
  approvedCapabilities: r.approved_capabilities,
  approvedBy: r.approved_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const PUBLICATION_COLUMNS =
  "id, app_id, version, token, expires_at, status, requested_by, decided_by, decided_at, findings, created_at";
type PublicationDb = {
  id: string;
  app_id: string;
  version: number;
  token: string;
  expires_at: Date;
  status: PublicationStatus;
  requested_by: string;
  decided_by: string | null;
  decided_at: Date | null;
  findings: Finding[];
  created_at: Date;
};
const toPublication = (r: PublicationDb): Publication => ({
  id: r.id,
  appId: r.app_id,
  version: r.version,
  token: r.token,
  expiresAt: r.expires_at,
  status: r.status,
  requestedBy: r.requested_by,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  findings: r.findings,
  createdAt: r.created_at,
});
type MiniAppDataDb = {
  id: string;
  data: Record<string, unknown>;
  created_by: string | null;
  publication_id: string | null;
  created_at: Date;
};
const toMiniAppData = (r: MiniAppDataDb): MiniAppData => ({
  id: r.id,
  data: r.data,
  createdBy: r.created_by,
  publicationId: r.publication_id,
  createdAt: r.created_at,
});
const ARTIFACT_COLUMNS = "id, agent_id, run_id, kind, title, current_version, created_at, updated_at";
const toArtifact = (r: ArtifactDb): ArtifactRecord => ({
  id: r.id,
  agentId: r.agent_id,
  runId: r.run_id,
  kind: r.kind,
  title: r.title,
  currentVersion: r.current_version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
interface CommentDb {
  id: string;
  version: number;
  excerpt: string;
  body: string;
  created_by: string;
  status: "open" | "applied";
  applied_version: number | null;
  run_id: string | null;
  created_at: Date;
}
const COMMENT_COLUMNS = "id, version, excerpt, body, created_by, status, applied_version, run_id, created_at";
const toComment = (r: CommentDb): ArtifactComment => ({
  id: r.id,
  version: r.version,
  excerpt: r.excerpt,
  body: r.body,
  createdBy: r.created_by,
  status: r.status,
  appliedVersion: r.applied_version,
  runId: r.run_id,
  createdAt: r.created_at,
});

interface SkillDb {
  id: string;
  name: string;
  description: string;
  instructions: string;
  source_kind: SkillSourceKind;
  source_url: string | null;
  author: string | null;
  license: string | null;
  license_ok: boolean;
  badge: SkillBadge;
  tools: string[];
  permissions: string[];
  context_tokens: number;
  findings: string[];
  status: SkillStatus;
  scout_query: string | null;
  created_at: Date;
  agent_ids: string[];
}
const SKILL_COLUMNS =
  "id, name, description, instructions, source_kind, source_url, author, license, license_ok, badge, tools, permissions, " +
  "context_tokens, findings, status, scout_query, created_at";
const toSkill = (r: SkillDb): SkillRecord => ({
  id: r.id,
  name: r.name,
  description: r.description,
  instructions: r.instructions,
  sourceKind: r.source_kind,
  sourceUrl: r.source_url,
  author: r.author,
  license: r.license,
  licenseOk: r.license_ok,
  badge: r.badge,
  tools: r.tools,
  permissions: r.permissions,
  contextTokens: r.context_tokens,
  findings: r.findings,
  status: r.status,
  scoutQuery: r.scout_query,
  createdAt: r.created_at,
  agentIds: r.agent_ids,
});

interface RoutineDb {
  id: string;
  agent_id: string;
  task: string;
  kind: RoutineKind;
  at_time: string | null;
  weekday: number | null;
  every_hours: number | null;
  timezone: string;
  next_run_at: Date;
  paused: boolean;
  done_when: DoneWhen | null;
  purpose: RoutineRecord["purpose"];
  created_by: string;
  created_at: Date;
}
const ROUTINE_COLUMNS =
  "id, agent_id, task, kind, at_time, weekday, every_hours, timezone, next_run_at, paused, done_when, purpose, created_by, created_at";
const toRoutine = (r: RoutineDb): RoutineRecord => ({
  id: r.id,
  agentId: r.agent_id,
  task: r.task,
  kind: r.kind,
  atTime: r.at_time,
  weekday: r.weekday,
  everyHours: r.every_hours,
  timezone: r.timezone,
  nextRunAt: r.next_run_at,
  paused: r.paused,
  doneWhen: r.done_when,
  purpose: r.purpose,
  createdBy: r.created_by,
  createdAt: r.created_at,
});
interface FileDb {
  id: string;
  agent_id: string;
  run_id: string | null;
  name: string;
  mime: string;
  size_bytes: number;
  created_at: Date;
}
const FILE_COLUMNS = "id, agent_id, run_id, name, mime, size_bytes, created_at";
const toFileMeta = (r: FileDb): FileMeta => ({
  id: r.id,
  agentId: r.agent_id,
  runId: r.run_id,
  name: r.name,
  mime: r.mime,
  sizeBytes: r.size_bytes,
  createdAt: r.created_at,
});

interface ReceiptDb {
  status: MapReceipt["status"];
  source_kind: MapReceipt["sourceKind"];
  source_id: string;
  run_id: string | null;
  created_at: Date;
}
interface MapFactDb extends ReceiptDb {
  id: string;
  entity_id: string;
  text: string;
}
interface MapLinkDb extends ReceiptDb {
  id: string;
  from_id: string;
  to_id: string;
  relation: string;
}
const RECEIPT_COLUMNS = "status, source_kind, source_id, run_id, created_at";
const toReceipt = (x: ReceiptDb) => ({
  status: x.status,
  sourceKind: x.source_kind,
  sourceId: x.source_id,
  runId: x.run_id,
  createdAt: x.created_at,
});

interface MemoryRowDb {
  id: string;
  agent_id: string;
  content: string;
  source: "agent" | "person";
  pinned: boolean;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}
const MEMORY_COLUMNS = "id, agent_id, content, source, pinned, created_by, created_at, updated_at";
const toMemory = (r: MemoryRowDb): MemoryRecord => ({
  id: r.id,
  agentId: r.agent_id,
  content: r.content,
  source: r.source,
  pinned: r.pinned,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

interface TableRowDb {
  id: string;
  name: string;
  columns: TableColumn[];
  owner_user_id: string;
  created_at: Date;
  grants: { teamId: string; access: "read" | "write" }[];
}
const TABLE_COLUMNS = `t.id, t.name, t.columns, t.owner_user_id, t.created_at,
  coalesce((select jsonb_agg(jsonb_build_object('teamId', g.team_id, 'access', g.access) order by g.created_at)
              from org_table_grants g where g.table_id = t.id), '[]'::jsonb) as grants`;
const toOrgTable = (r: TableRowDb): OrgTableRecord => ({
  id: r.id,
  name: r.name,
  columns: r.columns,
  ownerUserId: r.owner_user_id,
  createdAt: r.created_at,
  grants: r.grants,
});
interface OrgRowDb {
  id: string;
  data: Record<string, unknown>;
  version: number;
  created_by_kind: "person" | "agent";
  created_by: string;
  created_at: Date;
  updated_at: Date;
}
const ROW_COLUMNS = "id, data, version, created_by_kind, created_by, created_at, updated_at";
const toOrgRow = (r: OrgRowDb): OrgTableRow => ({
  id: r.id,
  data: r.data,
  version: r.version,
  createdByKind: r.created_by_kind,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Cada mudança de linha vira uma versão (spec 151). */
async function insertRowVersion(
  c: pg.PoolClient,
  ctx: TenantContext,
  rowId: string,
  version: number,
  data: unknown,
  deleted: boolean,
) {
  await c.query(
    `insert into org_table_row_versions (partner_id, enterprise_id, organization_id, workspace_id, environment, row_id, version,
                                         data, deleted, changed_by_kind, changed_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'person', $10)`,
    [
      ctx.partnerId,
      ctx.enterpriseId,
      ctx.organizationId,
      ctx.workspaceId,
      ctx.environment,
      rowId,
      version,
      JSON.stringify(data),
      deleted,
      ctx.userId,
    ],
  );
}

const toAgent = (r: AgentRow): AgentRecord => ({
  id: r.id,
  name: r.name,
  instructions: r.instructions,
  model: r.model,
  maxConcurrency: r.max_concurrency,
  memberId: r.member_id,
  area: r.area,
  runBudgetMicros: r.run_budget_micros === null ? null : Number(r.run_budget_micros),
  work: r.work,
  autonomy: r.autonomy,
  reviewDeliveries: r.review_deliveries,
  pausedAt: r.paused_at,
  createdAt: r.created_at,
});

interface InstallationRow {
  id: string;
  item_id: string;
  version_id: string;
  version: string;
  package_hash: string;
  agent_id: string;
  permissions: GalleryInstallationRecord["permissions"];
  installed_by: string;
  installed_at: Date;
}
const INSTALLATION_COLUMNS =
  "id, item_id, version_id, version, package_hash, agent_id, permissions, installed_by, installed_at";
const toInstallation = (r: InstallationRow): GalleryInstallationRecord => ({
  id: r.id,
  itemId: r.item_id,
  versionId: r.version_id,
  version: r.version,
  packageHash: r.package_hash,
  agentId: r.agent_id,
  permissions: r.permissions,
  installedBy: r.installed_by,
  installedAt: r.installed_at,
});

interface McpConnectionRow {
  id: string;
  name: string;
  url: string;
  status: McpConnectionRecord["status"];
  auth_sealed: string | null;
  pending_sealed: string | null;
  last_error: string | null;
  checked_at: Date | null;
  created_at: Date;
  scope: "workspace" | "personal";
  created_by: string;
  consecutive_failures: number;
  last_ok_at: Date | null;
}
const MCP_CONNECTION_COLUMNS =
  "id, name, url, status, auth_sealed, pending_sealed, last_error, checked_at, created_at, scope, created_by, " +
  "consecutive_failures, last_ok_at";
const toMcpConnection = (r: McpConnectionRow): McpConnectionRecord => ({
  id: r.id,
  name: r.name,
  url: r.url,
  status: r.status,
  authSealed: r.auth_sealed,
  pendingSealed: r.pending_sealed,
  lastError: r.last_error,
  checkedAt: r.checked_at,
  createdAt: r.created_at,
  scope: r.scope,
  createdBy: r.created_by,
  consecutiveFailures: r.consecutive_failures,
  lastOkAt: r.last_ok_at,
});
interface McpToolRow {
  id: string;
  connection_id: string;
  name: string;
  definition: McpToolDefinition;
  definition_hash: string;
  undo: McpToolRecord["undo"];
  status: McpToolRecord["status"];
  pending_definition: McpToolDefinition | null;
  pending_hash: string | null;
  updated_at: Date;
}
const MCP_TOOL_COLUMNS =
  "id, connection_id, name, definition, definition_hash, undo, status, pending_definition, pending_hash, updated_at";
const toMcpTool = (r: McpToolRow): McpToolRecord => ({
  id: r.id,
  connectionId: r.connection_id,
  name: r.name,
  definition: r.definition,
  definitionHash: r.definition_hash,
  undo: r.undo,
  status: r.status,
  pendingDefinition: r.pending_definition,
  pendingHash: r.pending_hash,
  updatedAt: r.updated_at,
});

interface ConversationRow {
  id: string;
  agent_id: string;
  title: string;
  delivery: "queue" | "steer";
  created_by: string;
  created_at: Date;
  handled_by: string | null;
  handled_since: Date | null;
}
const CONVERSATION_COLUMNS = "id, agent_id, title, delivery, created_by, created_at, handled_by, handled_since";
const toConversation = (r: ConversationRow): ConversationRecord => ({
  id: r.id,
  agentId: r.agent_id,
  title: r.title,
  delivery: r.delivery,
  createdBy: r.created_by,
  createdAt: r.created_at,
  handledBy: r.handled_by,
  handledSince: r.handled_since,
});
interface MessageRow {
  id: string;
  conversation_id: string;
  body: string;
  position: number;
  kind: "inbound" | "reply";
  status: QueuedMessageRecord["status"];
  run_id: string | null;
  created_by: string;
  created_at: Date;
}
const MESSAGE_COLUMNS = "id, conversation_id, body, position, kind, status, run_id, created_by, created_at";
const toMessage = (r: MessageRow): QueuedMessageRecord => ({
  id: r.id,
  conversationId: r.conversation_id,
  body: r.body,
  position: r.position,
  kind: r.kind,
  status: r.status,
  runId: r.run_id,
  createdBy: r.created_by,
  createdAt: r.created_at,
});

interface RunRow {
  id: string;
  agent_id: string;
  input: string;
  status: RunStatus;
  output: string | null;
  error: string | null;
  claims: number;
  budget_micros: string | null;
  spent_micros: string;
  escalation: Escalation | null;
  done_when: DoneWhen | null;
  closing: Closing | null;
  evidence: Evidence | null;
  review: CrossReview | null;
  conversation_id: string | null;
  parent_run_id: string | null;
  requester_chain: ChainLink[];
  routine_id: string | null;
  created_at: Date;
  finished_at: Date | null;
}
const RUN_COLUMNS =
  "id, agent_id, input, status, output, error, claims, budget_micros, spent_micros, escalation, done_when, closing, evidence, review, " +
  "conversation_id, parent_run_id, requester_chain, routine_id, created_at, finished_at";
const toRun = (r: RunRow): RunRecord => ({
  id: r.id,
  agentId: r.agent_id,
  input: r.input,
  status: r.status,
  output: r.output,
  error: r.error,
  claims: r.claims,
  budgetMicros: r.budget_micros === null ? null : Number(r.budget_micros),
  spentMicros: Number(r.spent_micros),
  escalation: r.escalation,
  doneWhen: r.done_when,
  closing: r.closing,
  evidence: r.evidence,
  review: r.review,
  conversationId: r.conversation_id,
  parentRunId: r.parent_run_id,
  requesterChain: r.requester_chain,
  routineId: r.routine_id,
  createdAt: r.created_at,
  finishedAt: r.finished_at,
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

  /** Chamada às funções do backoffice com a pessoa no contexto; recusa do banco (42501) vira `forbidden`. */
  async function staffCall<A>(userId: string, work: (c: pg.PoolClient) => Promise<A>): Promise<A | "forbidden"> {
    if (!UUID.test(userId)) return "forbidden";
    try {
      return await transaction({ user_id: userId }, work);
    } catch (error) {
      if ((error as { code?: string }).code === "42501") return "forbidden";
      throw error;
    }
  }

  /** Recusa de aluguel do banco (WW001) vira `LeaseLost` para o trabalhador parar. */
  async function leased<A>(work: () => Promise<A>): Promise<A> {
    try {
      return await work();
    } catch (error) {
      if ((error as { code?: string }).code === "WW001") throw new LeaseLost();
      throw error;
    }
  }
  /** Função do banco que confere o aluguel e devolve o resultado em jsonb ou texto. */
  const stored = <A>(sql: string, values: unknown[]) =>
    leased(() =>
      transaction({}, async (c) => {
        const r = await c.query<{ result: A }>(`select ${sql} as result`, values);
        return (r.rows[0] as { result: A }).result;
      }),
    );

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
            support_until: Date | null;
            support_reason: string | null;
          }>(
            `select o.id as org_id, o.name as org_name, m.role, o.require_two_factor, e.id as ent_id, e.name as ent_name,
                    s.expires_at as support_until, s.reason as support_reason,
                    w.id as ws_id, w.name as ws_name, w.slug as ws_slug
               from organizations o
               join organization_members m on m.organization_id = o.id and m.user_id = wwa_ctx_uuid('user_id')
               join enterprises e on e.id = o.enterprise_id
               left join workspaces w on w.organization_id = o.id and w.archived_at is null
               left join lateral (
                 select i.expires_at, i.reason from impersonation_sessions i
                  where i.organization_id = o.id and i.expires_at > now() order by i.expires_at desc limit 1
               ) s on true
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
              supportAccess:
                r.support_until === null ? null : { until: r.support_until, reason: r.support_reason ?? "" },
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

    publicMiniApp(token) {
      return transaction({}, async (c) => {
        const r = await c.query<{
          result: { status: string; title?: string; source?: string; capabilities?: string[]; expiresAt?: string };
        }>("select wwa_public_app_open($1) as result", [token]);
        const x = r.rows[0]?.result;
        if (x === undefined || x.status !== "ok") return null;
        return {
          title: x.title ?? "",
          source: x.source ?? "",
          capabilities: x.capabilities ?? [],
          expiresAt: new Date(x.expiresAt ?? 0),
        };
      });
    },
    publicMiniAppSubmit(token, data) {
      return transaction({}, async (c) => {
        const r = await c.query<{ result: { status: string; id?: string } }>(
          "select wwa_public_app_submit($1, $2) as result",
          [token, JSON.stringify(data)],
        );
        const x = r.rows[0]?.result;
        if (x?.status === "ok" && x.id !== undefined) return { id: x.id };
        return x?.status === "forbidden" ? "forbidden" : x?.status === "invalid" ? "invalid" : "not_found";
      });
    },

    createOrganization(userId, input) {
      if (!UUID.test(userId)) return Promise.reject(new Error("sem identidade"));
      return transaction({ user_id: userId }, async (c) => {
        const row = (
          await c.query<{ organization_id: string; workspace_id: string }>(
            "select organization_id, workspace_id from wwa_create_organization($1, $2, $3, $4, $5, $6, $7)",
            [
              input.name,
              input.slug,
              input.country,
              input.website,
              input.taxId,
              JSON.stringify(input.profile),
              JSON.stringify(input.suggestions),
            ],
          )
        ).rows[0];
        if (row === undefined) throw new Error("organização não criada");
        return { organizationId: row.organization_id, workspaceId: row.workspace_id };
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
          async offboard(target) {
            await c.query("savepoint offboard");
            try {
              const r = await c.query<{ result: OffboardResult }>("select wwa_offboard_member($1, $2) as result", [
                organizationId,
                target,
              ]);
              await c.query("release savepoint offboard");
              const result = r.rows[0]?.result;
              if (result === undefined) throw new Error("desligamento sem retorno");
              return result;
            } catch (error) {
              await c.query("rollback to savepoint offboard");
              const code = (error as { code?: string }).code;
              if (code === "P0002") return "not_found";
              if (code === "23514") return "conflict";
              throw error;
            }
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

    workflows: workflowQueue(transaction),
    runs: {
      ...brainRuns(transaction, leased),
      ...signalRuns(transaction, leased),
      claim(worker, leaseSeconds) {
        return transaction({}, async (c) => {
          await c.query("select wwa_run_settle_canceled()");
          const r = (
            await c.query<{
              run_id: string;
              token: string;
              model: string;
              instructions: string;
              input: string;
              max_steps: number;
              budget_micros: string | null;
              done_when: DoneWhen | null;
              history: { input: string; output: string | null }[];
              requester_chain: ChainLink[];
              organization_id: string;
              workspace_id: string;
              agent_id: string;
              area: AgentArea;
              work: WorkKind | null;
              autonomy: Autonomy;
              purpose: RunPurpose;
              review_deliveries: boolean;
              conduct: ConductRule[];
            }>("select * from wwa_run_claim($1, $2)", [worker, leaseSeconds])
          ).rows[0];
          return r === undefined
            ? null
            : {
                runId: r.run_id,
                token: Number(r.token),
                model: r.model,
                instructions: r.instructions,
                input: r.input,
                maxSteps: r.max_steps,
                budgetMicros: r.budget_micros === null ? null : Number(r.budget_micros),
                doneWhen: r.done_when,
                history: r.history,
                requesterChain: r.requester_chain,
                organizationId: r.organization_id,
                workspaceId: r.workspace_id,
                agentId: r.agent_id,
                area: r.area,
                work: r.work,
                autonomy: r.autonomy,
                purpose: r.purpose,
                reviewDeliveries: r.review_deliveries,
                conduct: r.conduct,
              };
        });
      },
      resources(runId, token) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<
              | { kind: "model"; data: RunResources["models"][number] }
              | { kind: "app"; data: RunResources["apps"][number] }
            >("select * from wwa_run_resources($1, $2)", [runId, token]);
            return {
              models: r.rows.flatMap((x) => (x.kind === "model" ? [x.data] : [])),
              apps: r.rows.flatMap((x) => (x.kind === "app" ? [x.data] : [])),
            };
          }),
        );
      },
      saveConnectionAuth(runId, token, connectionId, authSealed) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ saved: boolean }>("select wwa_run_connection_auth($1, $2, $3, $4) as saved", [
              runId,
              token,
              connectionId,
              authSealed,
            ]);
            return r.rows[0]?.saved ?? false;
          }),
        );
      },
      journal(runId, token) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ seq: number; kind: JournalEvent["kind"]; data: unknown }>(
              "select * from wwa_run_journal($1, $2)",
              [runId, token],
            );
            return r.rows.map((e) => ({ seq: e.seq, kind: e.kind, data: e.data }) as JournalEvent);
          }),
        );
      },
      append(runId, token, kind, data) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ seq: number }>("select wwa_run_append($1, $2, $3, $4) as seq", [
              runId,
              token,
              kind,
              JSON.stringify(data ?? {}),
            ]);
            return r.rows[0]?.seq ?? 0;
          }),
        );
      },
      takeSteers(runId, token) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ seq: number; body: string }>("select * from wwa_run_take_steers($1, $2)", [
              runId,
              token,
            ]);
            return r.rows;
          }),
        );
      },
      delegate(runId, token, agentName, task) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ id: string | null }>("select wwa_run_delegate($1, $2, $3, $4) as id", [
              runId,
              token,
              agentName,
              task,
            ]);
            return r.rows[0]?.id ?? null;
          }),
        );
      },
      team(runId, token) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ team: TeamMate[] }>("select wwa_run_team($1, $2) as team", [runId, token]);
            return r.rows[0]?.team ?? [];
          }),
        );
      },
      split(runId, token, callId, parts) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ results: PartResult[] | null }>(
              "select wwa_run_split($1, $2, $3, $4) as results",
              [runId, token, callId, JSON.stringify(parts)],
            );
            return r.rows[0]?.results ?? null;
          }),
        );
      },
      artifactWrite(runId, token, input) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ result: ArtifactWriteResult }>(
              "select wwa_run_artifact_write($1, $2, $3, $4, $5, $6, $7) as result",
              [runId, token, input.artifactId, input.kind, input.title, input.content, input.note],
            );
            return r.rows[0]?.result ?? { status: "invalid" };
          }),
        );
      },
      appWrite(runId, token, input) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ result: MiniAppWriteResult }>(
              "select wwa_run_app_write($1, $2, $3, $4, $5, $6, $7) as result",
              [runId, token, input.appId, input.title, input.source, [...input.capabilities], input.note],
            );
            return r.rows[0]?.result ?? { status: "invalid" };
          }),
        );
      },
      async dueRoutines(limit) {
        return transaction({}, async (c) => {
          const r = await c.query<{
            id: string;
            kind: RoutineKind;
            at_time: string | null;
            weekday: number | null;
            every_hours: number | null;
            timezone: string;
            next_run_at: Date;
          }>("select * from wwa_routines_due($1)", [limit]);
          return r.rows.map((x) => ({
            id: x.id,
            kind: x.kind,
            atTime: x.at_time,
            weekday: x.weekday,
            everyHours: x.every_hours,
            timezone: x.timezone,
            nextRunAt: x.next_run_at,
          }));
        });
      },
      async fireRoutine(id, expected, next) {
        return transaction({}, async (c) => {
          const r = await c.query<{ id: string | null }>("select wwa_routine_fire($1, $2, $3) as id", [
            id,
            expected,
            next,
          ]);
          return r.rows[0]?.id ?? null;
        });
      },
      saveFile(runId, token, name, mime, content) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ id: string }>("select wwa_run_save_file($1, $2, $3, $4, $5) as id", [
              runId,
              token,
              name,
              mime,
              content,
            ]);
            const id = r.rows[0]?.id;
            if (id === undefined) throw new Error("arquivo sem id");
            return id;
          }),
        );
      },
      mapPropose(runId, token, p) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ result: MapProposeResult }>(
              "select wwa_run_map_propose($1, $2, $3, $4, $5, $6, $7, $8) as result",
              [runId, token, p.kind, p.name, p.fact, p.relation, p.targetKind, p.targetName],
            );
            return r.rows[0]?.result ?? { status: "invalid" };
          }),
        );
      },
      notes: (runId, token) => stored<AgentNote[]>("wwa_run_memories($1, $2)", [runId, token]),
      remember: (runId, token, content, replaces = null) =>
        stored<RememberResult>("wwa_run_remember($1, $2, $3, $4)", [runId, token, content, replaces]),
      tables: (runId, token) => stored<AgentTable[]>("wwa_run_tables($1, $2)", [runId, token]),
      tableRows: (runId, token, tableId, max) =>
        stored<AgentTableRows | null>("wwa_run_table_rows($1, $2, $3, $4)", [runId, token, tableId, max]),
      tableUpdate: (runId, token, tableId, rowId, values) =>
        stored<TableUpdateResult>("wwa_run_table_update($1, $2, $3, $4, $5)", [
          runId,
          token,
          tableId,
          rowId,
          JSON.stringify(values),
        ]),
      files: (runId, token) => stored<StoredFile[]>("wwa_run_files($1, $2)", [runId, token]),
      fileText: (runId, token, fileId) => stored<string | null>("wwa_run_file($1, $2, $3)", [runId, token, fileId]),
      tableInsert(runId, token, table, values) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ result: TableInsertResult }>(
              "select wwa_run_table_insert($1, $2, $3, $4) as result",
              [runId, token, table, JSON.stringify(values)],
            );
            return r.rows[0]?.result ?? { status: "not_found" };
          }),
        );
      },
      requestApproval(runId, token, call, conduct = null) {
        return leased(() =>
          transaction({}, async (c) => {
            const r = await c.query<{ id: string }>("select wwa_run_request_approval($1, $2, $3, $4, $5, $6) as id", [
              runId,
              token,
              call.id,
              call.name,
              JSON.stringify(call.arguments ?? {}),
              conduct === null ? null : JSON.stringify(conduct),
            ]);
            return r.rows[0]?.id ?? "";
          }),
        );
      },
      heartbeat(runId, token, leaseSeconds) {
        return transaction({}, async (c) => {
          const r = await c.query<{ state: "ok" | "lost" | "canceled" }>(
            "select wwa_run_heartbeat($1, $2, $3) as state",
            [runId, token, leaseSeconds],
          );
          return r.rows[0]?.state ?? "lost";
        });
      },
      async finish(runId, token, outcome) {
        await leased(() =>
          transaction({}, (c) =>
            c.query("select wwa_run_finish($1, $2, $3, $4, $5, $6, $7, $8)", [
              runId,
              token,
              outcome.status,
              outcome.output,
              outcome.error,
              outcome.escalation === undefined ? null : JSON.stringify(outcome.escalation),
              outcome.closing ?? null,
              outcome.evidence == null ? null : JSON.stringify(outcome.evidence),
            ]),
          ),
        );
      },
    },

    webhooks: {
      claim(batch) {
        return transaction({}, async (c) => {
          const r = await c.query<{
            id: string;
            url: string;
            secret_sealed: string;
            event_id: string;
            event_type: string;
            payload: unknown;
            attempts: number;
          }>("select * from wwa_webhook_claim($1)", [batch]);
          return r.rows.map((d) => ({
            id: d.id,
            url: d.url,
            secretSealed: d.secret_sealed,
            eventId: d.event_id,
            eventType: d.event_type,
            payload: d.payload,
            attempts: d.attempts,
          }));
        });
      },
      async result(id, outcome) {
        await transaction({}, (c) =>
          c.query("select wwa_webhook_result($1, $2, $3, $4)", [id, outcome.ok, outcome.statusCode, outcome.error]),
        );
      },
    },

    staffRole(userId) {
      if (!UUID.test(userId)) return Promise.resolve(null);
      return transaction({ user_id: userId }, async (c) => {
        const role = (await c.query<{ role: StaffRole | null }>("select wwa_staff_role() as role")).rows[0]?.role;
        return role ?? null;
      });
    },
    staffOrganizations(userId, search) {
      return staffCall(userId, async (c) => {
        const r = await c.query<{
          id: string;
          name: string;
          slug: string;
          country: string;
          enterprise_name: string;
          plan_key: string;
          people: string;
          workspaces: string;
        }>("select * from wwa_staff_organizations($1)", [search]);
        return r.rows.map((o) => ({
          id: o.id,
          name: o.name,
          slug: o.slug,
          country: o.country,
          enterpriseName: o.enterprise_name,
          planKey: o.plan_key,
          people: Number(o.people),
          workspaces: Number(o.workspaces),
        }));
      });
    },
    async staffImpersonate(userId, input) {
      if (!UUID.test(input.organizationId)) return "not_found";
      try {
        return await staffCall(userId, async (c) => {
          const row = (
            await c.query<{ session_id: string; expires_at: Date }>("select * from wwa_staff_impersonate($1, $2, $3)", [
              input.organizationId,
              input.reason,
              input.minutes,
            ])
          ).rows[0];
          if (row === undefined) throw new Error("impersonação sem retorno");
          return { id: row.session_id, expiresAt: row.expires_at };
        });
      } catch (error) {
        if ((error as { code?: string }).code === "P0002") return "not_found";
        throw error;
      }
    },
    staffOrganizationView(userId, organizationId) {
      return staffCall(userId, async (c) => {
        const view = (
          await c.query<{ v: Record<string, unknown> }>("select wwa_staff_org_view($1) as v", [organizationId])
        ).rows[0]?.v as
          | {
              organization: { id: string; name: string; country: string; enterprise: string };
              expiresAt: string;
              reason: string;
              plan: string;
              workspaces: { id: string; name: string; slug: string }[];
              people: { name: string; email: string; role: string }[];
              audit: { action: string; at: string }[];
            }
          | undefined;
        if (view === undefined) throw new Error("visão sem retorno");
        return {
          ...view,
          expiresAt: new Date(view.expiresAt),
          audit: view.audit.map((a) => ({ action: a.action, at: new Date(a.at) })),
        };
      });
    },
    staffAudit(userId, limit) {
      return staffCall(userId, async (c) => {
        const r = await c.query<{
          id: string;
          actor_name: string;
          action: string;
          target_id: string | null;
          reason: string | null;
          at: Date;
        }>("select * from wwa_staff_audit($1)", [limit]);
        return r.rows.map((a) => ({
          id: a.id,
          actorName: a.actor_name,
          action: a.action,
          targetId: a.target_id,
          reason: a.reason,
          at: a.at,
        }));
      });
    },

    clients: createClientStore(transaction),

    async resolveApiKey(secret) {
      if (!/^wwa_(live|test)_[0-9A-Za-z]{20,80}$/.test(secret)) return null;
      const hash = await sha256Hex(secret);
      const key = await transaction(
        {},
        async (c) =>
          (
            await c.query<{
              id: string;
              user_id: string;
              organization_id: string;
              workspace_id: string;
              environment: EnvironmentName;
              scopes: string[];
            }>("select * from wwa_api_key_lookup($1)", [hash])
          ).rows[0],
      );
      if (key === undefined) return null;
      // Último uso, já com o contexto da chave (o RLS de api_keys exige workspace e ambiente).
      await transaction(
        {
          user_id: key.user_id,
          organization_id: key.organization_id,
          workspace_id: key.workspace_id,
          environment: key.environment,
        },
        (c) => c.query("update api_keys set last_used_at = now() where id = $1", [key.id]),
      );
      return {
        id: key.id,
        userId: key.user_id,
        organizationId: key.organization_id,
        workspaceId: key.workspace_id,
        environment: key.environment,
        scopes: key.scopes,
      };
    },

    inBilling(userId, organizationId, work) {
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
        const ops = billingOps(c, organizationId);
        return work({
          ...ops.tx,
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
        });
      });
    },

    inDirectory<A>(userId: string, organizationId: string, work: (tx: DirectoryTx) => Promise<A>): Promise<A | null> {
      if (!UUID.test(userId) || !UUID.test(organizationId)) return Promise.resolve(null);
      return transaction({ user_id: userId, organization_id: organizationId }, async (c) => {
        const org = (
          await c.query<{ partner_id: string; enterprise_id: string; visibility_rule: "team" | "open" }>(
            `select o.partner_id, o.enterprise_id, o.visibility_rule from organizations o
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
        const DEPT = "id, name, parent_id, lead_member_id";
        const toDept = (r: { id: string; name: string; parent_id: string | null; lead_member_id: string | null }) =>
          ({ id: r.id, name: r.name, parentId: r.parent_id, leadMemberId: r.lead_member_id }) satisfies Department;
        const one = async (sql: string, args: unknown[]) => (await c.query(sql, args)).rowCount === 1;
        const tx: DirectoryTx = {
          async read() {
            const rule = (
              await c.query<{ visibility_rule: "team" | "open" }>(
                "select visibility_rule from organizations where id = $1",
                [organizationId],
              )
            ).rows[0]?.visibility_rule;
            const members = await c.query<{
              id: string;
              kind: "person" | "agent";
              user_id: string | null;
              name: string | null;
              user_name: string | null;
              email: string | null;
              title: string | null;
              responsible_user_id: string | null;
            }>(
              `select m.id, m.kind, m.user_id, m.name, u.name as user_name, u.email, m.title, m.responsible_user_id
                 from members m left join users u on u.id = m.user_id
                where m.organization_id = $1 order by coalesce(u.name, m.name), m.id`,
              [organizationId],
            );
            const departments = await c.query(
              `select ${DEPT} from departments where organization_id = $1 order by name, id`,
              [organizationId],
            );
            const teams = await c.query<{ id: string; name: string; department_id: string }>(
              "select id, name, department_id from teams where organization_id = $1 order by name, id",
              [organizationId],
            );
            const memberships = await c.query<{
              id: string;
              team_id: string;
              member_id: string;
              role: "member" | "lead";
            }>(
              "select id, team_id, member_id, role from team_memberships where organization_id = $1 order by created_at, id",
              [organizationId],
            );
            return {
              visibilityRule: rule ?? org.visibility_rule,
              members: members.rows.map((m) => ({
                id: m.id,
                kind: m.kind,
                userId: m.user_id,
                name: m.user_name ?? m.name ?? "",
                email: m.email,
                title: m.title,
                responsibleUserId: m.responsible_user_id,
              })),
              departments: departments.rows.map(toDept),
              teams: teams.rows.map((t) => ({ id: t.id, name: t.name, departmentId: t.department_id })),
              memberships: memberships.rows.map((m) => ({
                id: m.id,
                teamId: m.team_id,
                memberId: m.member_id,
                role: m.role,
              })),
            };
          },
          async createDepartment(input) {
            if (
              input.parentId !== null &&
              !(await one("select 1 from departments where organization_id = $1 and id = $2", [
                organizationId,
                input.parentId,
              ]))
            ) {
              return "not_found";
            }
            return nameTaken("department_insert", "departments_organization_id_parent_id_name_key", async () => {
              const r = await c.query(
                `insert into departments (partner_id, enterprise_id, organization_id, parent_id, name)
                 values ($1, $2, $3, $4, $5) returning ${DEPT}`,
                [org.partner_id, org.enterprise_id, organizationId, input.parentId, input.name],
              );
              return toDept(r.rows[0]);
            });
          },
          async updateDepartment(input) {
            if (
              !(await one("select 1 from departments where organization_id = $1 and id = $2", [
                organizationId,
                input.id,
              ]))
            ) {
              return "not_found";
            }
            if (
              input.parentId !== undefined &&
              input.parentId !== null &&
              !(await one("select 1 from departments where organization_id = $1 and id = $2", [
                organizationId,
                input.parentId,
              ]))
            ) {
              return "not_found";
            }
            if (input.leadMemberId !== undefined && input.leadMemberId !== null) {
              const lead = (
                await c.query<{ kind: string }>("select kind from members where organization_id = $1 and id = $2", [
                  organizationId,
                  input.leadMemberId,
                ])
              ).rows[0];
              if (lead === undefined) return "not_found";
              if (lead.kind !== "person") return "not_person";
            }
            await c.query("savepoint department_update");
            try {
              const r = await c.query(
                `update departments
                    set parent_id = case when $3 then $4::uuid else parent_id end,
                        lead_member_id = case when $5 then $6::uuid else lead_member_id end,
                        lead_kind = case when $5 then (case when $6::uuid is null then null else 'person' end) else lead_kind end
                  where organization_id = $1 and id = $2 returning ${DEPT}`,
                [
                  organizationId,
                  input.id,
                  input.parentId !== undefined,
                  input.parentId ?? null,
                  input.leadMemberId !== undefined,
                  input.leadMemberId ?? null,
                ],
              );
              await c.query("release savepoint department_update");
              return toDept(r.rows[0]);
            } catch (error) {
              await c.query("rollback to savepoint department_update");
              const e = error as { code?: string; constraint?: string };
              if (e.code === "23514" && e.constraint === "departments_no_cycle") return "cycle";
              if (e.code === "23505") throw new AccessNameTaken();
              throw error;
            }
          },
          async deleteDepartment(id) {
            if (
              !(await one("select 1 from departments where organization_id = $1 and id = $2", [organizationId, id]))
            ) {
              return "not_found";
            }
            const used = await c.query(
              `select 1 from departments where organization_id = $1 and parent_id = $2
               union all select 1 from teams where organization_id = $1 and department_id = $2 limit 1`,
              [organizationId, id],
            );
            if ((used.rowCount ?? 0) > 0) return "in_use";
            await c.query("delete from departments where organization_id = $1 and id = $2", [organizationId, id]);
            return "ok";
          },
          async createTeam(input) {
            if (
              !(await one("select 1 from departments where organization_id = $1 and id = $2", [
                organizationId,
                input.departmentId,
              ]))
            ) {
              return "not_found";
            }
            return nameTaken("team_insert", "teams_department_id_name_key", async () => {
              const r = await c.query<{ id: string; name: string; department_id: string }>(
                `insert into teams (partner_id, enterprise_id, organization_id, department_id, name)
                 values ($1, $2, $3, $4, $5) returning id, name, department_id`,
                [org.partner_id, org.enterprise_id, organizationId, input.departmentId, input.name],
              );
              const t = r.rows[0];
              if (t === undefined) throw new Error("insert sem retorno");
              return { id: t.id, name: t.name, departmentId: t.department_id };
            });
          },
          async deleteTeam(id) {
            return one("delete from teams where organization_id = $1 and id = $2", [organizationId, id]);
          },
          async addToTeam(input) {
            if (
              !(await one("select 1 from teams where organization_id = $1 and id = $2", [organizationId, input.teamId]))
            ) {
              return "not_found";
            }
            const member = (
              await c.query<{ kind: string }>("select kind from members where organization_id = $1 and id = $2", [
                organizationId,
                input.memberId,
              ])
            ).rows[0];
            if (member === undefined) return "not_found";
            if (input.role === "lead" && member.kind !== "person") return "not_person";
            const r = await c.query<{ id: string; team_id: string; member_id: string; role: "member" | "lead" }>(
              `insert into team_memberships (organization_id, team_id, member_id, member_kind, role)
               values ($1, $2, $3, $4, $5)
               on conflict (team_id, member_id) do update set role = excluded.role
               returning id, team_id, member_id, role`,
              [organizationId, input.teamId, input.memberId, member.kind, input.role],
            );
            const m = r.rows[0];
            if (m === undefined) throw new Error("insert sem retorno");
            return { id: m.id, teamId: m.team_id, memberId: m.member_id, role: m.role };
          },
          async removeFromTeam(id) {
            return one("delete from team_memberships where organization_id = $1 and id = $2", [organizationId, id]);
          },
          async updateAgentMember(input) {
            const responsible = input.responsibleUserId ?? null;
            if (
              responsible !== null &&
              !(await one("select 1 from members where organization_id = $1 and user_id = $2", [
                organizationId,
                responsible,
              ]))
            )
              return "not_person";
            const changed = await one(
              `update members set title = case when $3 then $4 else title end,
                                  responsible_user_id = coalesce($5, responsible_user_id)
                where organization_id = $1 and id = $2 and kind = 'agent'`,
              [organizationId, input.memberId, input.title !== undefined, input.title ?? null, responsible],
            );
            return changed ? "ok" : "not_found";
          },
          async setVisibilityRule(rule) {
            await c.query("update organizations set visibility_rule = $2 where id = $1", [organizationId, rule]);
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
        // Régua de visibilidade (spec 133): a aplicação decide por authz.can(visibility.all); o banco aplica em wwa_sees_author.
        sees_all: ctx.seesAll === true ? "on" : "off",
      };
      // Filtro na aplicação além do RLS (defesa em profundidade, FR-006).
      const scope = "organization_id = $1 and workspace_id = $2 and environment = $3";
      const scopeArgs = [ctx.organizationId, ctx.workspaceId, ctx.environment];
      return transaction(settings, (c) =>
        work({
          ...clientOps(c, ctx, scope, scopeArgs),
          ...brainOps(c, ctx, scope, scopeArgs),
          ...signalOps(c, ctx, scope, scopeArgs),
          ...workflowOps(c, ctx, scope, scopeArgs),
          ...conductOps(c, ctx),
          async getOrganizationProfile() {
            const r = await c.query<{
              name: string;
              website: string | null;
              tax_id: string | null;
              company_profile: OrganizationProfile["profile"];
              suggestions: OrganizationProfile["suggestions"];
            }>("select name, website, tax_id, company_profile, suggestions from organizations where id = $1", [
              ctx.organizationId,
            ]);
            const row = r.rows[0];
            return {
              name: row?.name ?? "",
              website: row?.website ?? null,
              taxId: row?.tax_id ?? null,
              profile: row?.company_profile ?? null,
              suggestions: row?.suggestions ?? null,
            };
          },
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
          async listAgents() {
            const r = await c.query<AgentRow>(
              `select ${AGENT_COLUMNS} from agents where ${scope} and archived_at is null
                order by created_at desc, id`,
              scopeArgs,
            );
            return r.rows.map(toAgent);
          },
          async insertAgent(input) {
            const r = await c.query<AgentRow>(
              `insert into agents (partner_id, enterprise_id, organization_id, workspace_id, environment, name, instructions, model,
                                   created_by, area, work, autonomy, review_deliveries)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning ${AGENT_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.name,
                input.instructions,
                input.model,
                ctx.userId,
                input.area,
                input.work ?? null,
                input.autonomy ?? "undoable",
                input.reviewDeliveries ?? false,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toAgent(row);
          },
          async updateAgent(id, patch) {
            const r = await c.query<AgentRow>(
              `update agents set model = coalesce($5, model), work = case when $6 then $7 else work end,
                                 autonomy = coalesce($8, autonomy), review_deliveries = coalesce($9, review_deliveries)
                where ${scope} and id = $4 and archived_at is null returning ${AGENT_COLUMNS}`,
              [
                ...scopeArgs,
                id,
                patch.model ?? null,
                patch.work !== undefined,
                patch.work ?? null,
                patch.autonomy ?? null,
                patch.reviewDeliveries ?? null,
              ],
            );
            const row = r.rows[0];
            return row === undefined ? null : toAgent(row);
          },
          async listModelConnections() {
            const r = await c.query<ModelConnectionDb>(
              `select ${MODEL_CONNECTION_COLUMNS} from model_connections where ${scope} and deleted_at is null
                order by created_at, id`,
              scopeArgs,
            );
            return r.rows.map(toModelConnection);
          },
          async saveModelConnection(input) {
            const r = await c.query<ModelConnectionDb>(
              `insert into model_connections (partner_id, enterprise_id, organization_id, workspace_id, environment, vendor,
                                              key_sealed, key_hint, models, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
               on conflict (workspace_id, environment, vendor) where deleted_at is null
               do update set key_sealed = excluded.key_sealed, key_hint = excluded.key_hint, models = excluded.models,
                             checked_at = now(), created_by = excluded.created_by
               returning ${MODEL_CONNECTION_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.vendor,
                input.keySealed,
                input.keyHint,
                JSON.stringify(input.models),
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toModelConnection(row);
          },
          async removeModelConnection(vendor) {
            const r = await c.query(
              `update model_connections set key_sealed = null, deleted_at = now()
                where ${scope} and vendor = $4 and deleted_at is null`,
              [...scopeArgs, vendor],
            );
            return (r.rowCount ?? 0) > 0;
          },
          async listAgentConnections() {
            const r = await c.query<{ agent_id: string; connection_id: string }>(
              `select agent_id, connection_id from agent_connections where ${scope} and enabled order by updated_at, id`,
              scopeArgs,
            );
            return r.rows.map((k) => ({ agentId: k.agent_id, connectionId: k.connection_id }));
          },
          async setAgentConnections(agentId, connectionIds) {
            const agent = await c.query(`select 1 from agents where ${scope} and id = $4 and archived_at is null`, [
              ...scopeArgs,
              agentId,
            ]);
            if (agent.rowCount !== 1) return false;
            await c.query(
              `update agent_connections set enabled = false, updated_at = now()
                where ${scope} and agent_id = $4 and enabled and not (connection_id = any($5::uuid[]))`,
              [...scopeArgs, agentId, connectionIds],
            );
            await c.query(
              `insert into agent_connections (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id,
                                              connection_id, created_by)
               select $1, $2, $3, $4, $5, $6, x, $8 from unnest($7::uuid[]) x
               on conflict (agent_id, connection_id) do update set enabled = true, updated_at = now()
                 where not agent_connections.enabled`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                agentId,
                connectionIds,
                ctx.userId,
              ],
            );
            return true;
          },
          async insertRun(input) {
            const agent = await c.query(`select 1 from agents where ${scope} and id = $4 and archived_at is null`, [
              ...scopeArgs,
              input.agentId,
            ]);
            if (agent.rowCount !== 1) return null;
            const conversationId = input.conversationId ?? null;
            if (conversationId !== null) {
              const found = await c.query(`select 1 from agent_conversations where ${scope} and id = $4`, [
                ...scopeArgs,
                conversationId,
              ]);
              if (found.rowCount !== 1) return null;
            }
            const r = await c.query<RunRow>(
              `insert into agent_runs (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, input, created_by,
                                       budget_micros, done_when, conversation_id, routine_id, purpose)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning ${RUN_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.agentId,
                input.input,
                ctx.userId,
                input.budgetMicros,
                input.doneWhen === null ? null : JSON.stringify(input.doneWhen),
                conversationId,
                input.routineId ?? null,
                input.purpose ?? "task",
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toRun(row);
          },
          async insertTaskRequest({ runId, previousRunId, metadata }) {
            const r = await c.query(
              `insert into task_requests (partner_id, enterprise_id, organization_id, workspace_id, environment, run_id,
                                          previous_run_id, metadata)
               values ($1, $2, $3, $4, $5, $6, $7, $8)
               on conflict (previous_run_id) where previous_run_id is not null do nothing`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                runId,
                previousRunId,
                JSON.stringify(metadata),
              ],
            );
            return r.rowCount === 1;
          },
          async getTaskRequest(runId) {
            const r = await c.query<{ previous_run_id: string | null; metadata: Record<string, string> }>(
              `select previous_run_id, metadata from task_requests where ${scope} and run_id = $4`,
              [...scopeArgs, runId],
            );
            const row = r.rows[0];
            return row === undefined ? null : { previousRunId: row.previous_run_id, metadata: row.metadata };
          },
          async listLiveRuns(since) {
            const r = await c.query<RunRow>(
              `select ${RUN_COLUMNS} from agent_runs where ${scope}
                  and (status in ('queued', 'running', 'awaiting_approval') or created_at >= $4 or finished_at >= $4
                       or id in (select distinct on (agent_id) id from agent_runs where ${scope}
                                  order by agent_id, created_at desc, id desc))
                order by created_at, id`,
              [...scopeArgs, since],
            );
            return r.rows.map(toRun);
          },
          async listPersonNames() {
            const r = await c.query<{ user_id: string; name: string }>(
              `select m.user_id, coalesce(u.name, m.name, '') as name from members m left join users u on u.id = m.user_id
                where m.organization_id = $1 and m.kind = 'person' and m.user_id is not null`,
              [ctx.organizationId],
            );
            return r.rows.map((x) => ({ userId: x.user_id, name: x.name }));
          },
          async listMiniApps() {
            const r = await c.query<MiniAppDb>(
              `select ${MINI_APP_COLUMNS} from mini_apps where ${scope} and deleted_at is null order by updated_at desc, id limit 200`,
              scopeArgs,
            );
            return r.rows.map(toMiniApp);
          },
          async getMiniApp(id) {
            const a = await c.query<MiniAppDb>(
              `select ${MINI_APP_COLUMNS} from mini_apps where ${scope} and deleted_at is null and id = $4`,
              [...scopeArgs, id],
            );
            const row = a.rows[0];
            if (row === undefined) return null;
            const versions = await c.query<{
              version: number;
              source: string;
              capabilities: string[];
              run_id: string | null;
              note: string | null;
              created_at: Date;
            }>(
              `select version, source, capabilities, run_id, note, created_at from mini_app_versions
                where ${scope} and app_id = $4 order by version`,
              [...scopeArgs, id],
            );
            const pubs = await c.query<PublicationDb>(
              `select ${PUBLICATION_COLUMNS} from mini_app_publications where ${scope} and app_id = $4 order by created_at desc, id`,
              [...scopeArgs, id],
            );
            return {
              app: toMiniApp(row),
              versions: versions.rows.map((v) => ({
                version: v.version,
                source: v.source,
                capabilities: v.capabilities,
                runId: v.run_id,
                note: v.note,
                createdAt: v.created_at,
              })),
              publications: pubs.rows.map(toPublication),
            };
          },
          async approveMiniApp(id, capabilities) {
            const r = await c.query<MiniAppDb>(
              `update mini_apps set approved_capabilities = $5, approved_by = wwa_ctx_uuid('user_id'), approved_at = now(),
                      updated_at = now()
                where ${scope} and deleted_at is null and id = $4 returning ${MINI_APP_COLUMNS}`,
              [...scopeArgs, id, [...capabilities]],
            );
            const row = r.rows[0];
            return row === undefined ? null : toMiniApp(row);
          },
          async listMiniAppData(appId) {
            const r = await c.query<MiniAppDataDb>(
              `select id, data, created_by, publication_id, created_at from mini_app_records
                where ${scope} and app_id = $4 and deleted_at is null order by created_at, id limit 500`,
              [...scopeArgs, appId],
            );
            return r.rows.map(toMiniAppData);
          },
          async insertMiniAppData(appId, data) {
            const r = await c.query<MiniAppDataDb>(
              `insert into mini_app_records (partner_id, enterprise_id, organization_id, workspace_id, environment, app_id, data, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, wwa_ctx_uuid('user_id'))
               returning id, data, created_by, publication_id, created_at`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                appId,
                JSON.stringify(data),
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("registro sem retorno");
            return toMiniAppData(row);
          },
          async insertPublication(input) {
            const r = await c.query<PublicationDb>(
              `insert into mini_app_publications (partner_id, enterprise_id, organization_id, workspace_id, environment, app_id, version,
                                                  token, expires_at, requested_by, findings)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, wwa_ctx_uuid('user_id'), $10) returning ${PUBLICATION_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.appId,
                input.version,
                input.token,
                input.expiresAt,
                JSON.stringify(input.findings),
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("publicação sem retorno");
            return toPublication(row);
          },
          async getPublication(id) {
            const r = await c.query<PublicationDb>(
              `select ${PUBLICATION_COLUMNS} from mini_app_publications where ${scope} and id = $4`,
              [...scopeArgs, id],
            );
            const row = r.rows[0];
            return row === undefined ? null : toPublication(row);
          },
          async setPublicationStatus(id, status) {
            const r = await c.query<PublicationDb>(
              `update mini_app_publications set status = $5, decided_by = wwa_ctx_uuid('user_id'), decided_at = now()
                where ${scope} and id = $4 returning ${PUBLICATION_COLUMNS}`,
              [...scopeArgs, id, status],
            );
            const row = r.rows[0];
            return row === undefined ? null : toPublication(row);
          },
          async listArtifacts() {
            const r = await c.query<ArtifactDb>(
              `select ${ARTIFACT_COLUMNS} from artifacts where ${scope} and deleted_at is null order by updated_at desc, id limit 200`,
              scopeArgs,
            );
            return r.rows.map(toArtifact);
          },
          async getArtifact(id) {
            const a = await c.query<ArtifactDb>(
              `select ${ARTIFACT_COLUMNS} from artifacts where ${scope} and deleted_at is null and id = $4`,
              [...scopeArgs, id],
            );
            const row = a.rows[0];
            if (row === undefined) return null;
            const versions = await c.query<{
              version: number;
              content: string;
              author_kind: "agent" | "person";
              author_id: string;
              run_id: string | null;
              note: string | null;
              created_at: Date;
            }>(
              `select version, content, author_kind, author_id, run_id, note, created_at from artifact_versions
                where ${scope} and artifact_id = $4 order by version`,
              [...scopeArgs, id],
            );
            const comments = await c.query<CommentDb>(
              `select ${COMMENT_COLUMNS} from artifact_comments where ${scope} and artifact_id = $4 order by created_at, id`,
              [...scopeArgs, id],
            );
            return {
              artifact: toArtifact(row),
              versions: versions.rows.map((v) => ({
                version: v.version,
                content: v.content,
                authorKind: v.author_kind,
                authorId: v.author_id,
                runId: v.run_id,
                note: v.note,
                createdAt: v.created_at,
              })),
              comments: comments.rows.map(toComment),
            };
          },
          async insertArtifactComment(input) {
            const r = await c.query<CommentDb>(
              `insert into artifact_comments (partner_id, enterprise_id, organization_id, workspace_id, environment, artifact_id, version, excerpt, body, created_by, run_id)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning ${COMMENT_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.artifactId,
                input.version,
                input.excerpt,
                input.body,
                ctx.userId,
                input.runId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("comentário sem retorno");
            return toComment(row);
          },
          async listSkills() {
            const r = await c.query<SkillDb>(
              `select ${SKILL_COLUMNS},
                      coalesce((select jsonb_agg(k.agent_id) from agent_skills k where k.skill_id = s.id and k.enabled), '[]'::jsonb)
                        as agent_ids
                 from skills s where ${scope} and deleted_at is null order by created_at desc, id`,
              scopeArgs,
            );
            return r.rows.map(toSkill);
          },
          async insertSkill(skill) {
            const r = await c.query<SkillDb>(
              `insert into skills (partner_id, enterprise_id, organization_id, workspace_id, environment, name, description, instructions, source_kind, source_url, author, license,
                                   license_ok, badge, tools, permissions, context_tokens, findings, status, scout_query, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
               returning ${SKILL_COLUMNS}, '[]'::jsonb as agent_ids`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                skill.name,
                skill.description,
                skill.instructions,
                skill.sourceKind,
                skill.sourceUrl,
                skill.author,
                skill.license,
                skill.licenseOk,
                skill.badge,
                JSON.stringify(skill.tools),
                JSON.stringify(skill.permissions),
                skill.contextTokens,
                JSON.stringify(skill.findings),
                skill.status,
                skill.scoutQuery,
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("skill sem retorno");
            return toSkill(row);
          },
          async setSkillStatus(id, status) {
            await c.query(`update skills set status = $5 where ${scope} and id = $4`, [...scopeArgs, id, status]);
          },
          async setAgentSkill(agentId, skillId, enabled) {
            await c.query(
              `insert into agent_skills (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, skill_id, enabled, added_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
               on conflict (agent_id, skill_id) do update set enabled = excluded.enabled`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                agentId,
                skillId,
                enabled,
                ctx.userId,
              ],
            );
          },
          async deleteSkill(id) {
            const r = await c.query(
              `update skills set deleted_at = now() where ${scope} and id = $4 and deleted_at is null`,
              [...scopeArgs, id],
            );
            return (r.rowCount ?? 0) > 0;
          },
          async listUsage(since) {
            const r = await c.query<{
              id: string;
              agent_id: string;
              status: RunStatus;
              closing: Closing | null;
              spent_micros: string;
              created_at: Date;
              input_tokens: string;
              output_tokens: string;
            }>(
              `select r.id, r.agent_id, r.status, r.closing, r.spent_micros, r.created_at,
                      coalesce(sum((e.data -> 'usage' ->> 'inputTokens')::bigint), 0) as input_tokens,
                      coalesce(sum((e.data -> 'usage' ->> 'outputTokens')::bigint), 0) as output_tokens
                 from agent_runs r
                 left join agent_run_events e on e.run_id = r.id and e.kind = 'model_turn'
                where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3 and r.created_at >= $4
                group by r.id`,
              [...scopeArgs, since],
            );
            return r.rows.map((x) => ({
              runId: x.id,
              agentId: x.agent_id,
              status: x.status,
              closing: x.closing,
              spentMicros: Number(x.spent_micros),
              inputTokens: Number(x.input_tokens),
              outputTokens: Number(x.output_tokens),
              createdAt: x.created_at,
            }));
          },
          async listModelUsage(since) {
            const r = await c.query<{
              run_id: string;
              agent_id: string;
              model: string | null;
              answered: string | null;
              turns: string;
              input_tokens: string;
              output_tokens: string;
              spent_micros: string;
            }>(
              `select r.id as run_id, r.agent_id, e.data ->> 'requested' as model, e.data ->> 'model' as answered, count(*) as turns,
                      coalesce(sum((e.data -> 'usage' ->> 'inputTokens')::bigint), 0) as input_tokens,
                      coalesce(sum((e.data -> 'usage' ->> 'outputTokens')::bigint), 0) as output_tokens,
                      coalesce(sum((e.data -> 'usage' ->> 'costMicros')::bigint), 0) as spent_micros
                 from agent_runs r
                 join agent_run_events e on e.run_id = r.id and e.kind = 'model_turn'
                where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3 and r.created_at >= $4
                group by r.id, 3, 4`,
              [...scopeArgs, since],
            );
            return r.rows.map((x) => ({
              runId: x.run_id,
              agentId: x.agent_id,
              model: x.model,
              answered: x.answered,
              turns: Number(x.turns),
              inputTokens: Number(x.input_tokens),
              outputTokens: Number(x.output_tokens),
              spentMicros: Number(x.spent_micros),
            }));
          },
          async listReviews(since) {
            const r = await c.query<{ run_id: string; agent_id: string; data: CrossReview }>(
              `select r.id as run_id, r.agent_id, e.data from agent_runs r
                 join agent_run_events e on e.run_id = r.id and e.kind = 'review'
                where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3 and r.created_at >= $4
                order by e.created_at, e.id`,
              [...scopeArgs, since],
            );
            return r.rows.map((x) => ({ ...x.data, runId: x.run_id, agentId: x.agent_id }));
          },
          async listRoiBaselines() {
            const r = await c.query<{ area: AgentArea; minutes_per_delivery: number; hourly_cost_micros: string }>(
              `select area, minutes_per_delivery, hourly_cost_micros from roi_baselines where ${scope} order by area`,
              scopeArgs,
            );
            return r.rows.map((x) => ({
              area: x.area,
              minutesPerDelivery: x.minutes_per_delivery,
              hourlyCostMicros: Number(x.hourly_cost_micros),
            }));
          },
          async setRoiBaseline(input) {
            await c.query(
              `insert into roi_baselines (partner_id, enterprise_id, organization_id, workspace_id, environment, area, minutes_per_delivery, hourly_cost_micros, updated_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
               on conflict (workspace_id, environment, area)
               do update set minutes_per_delivery = excluded.minutes_per_delivery,
                             hourly_cost_micros = excluded.hourly_cost_micros, updated_by = excluded.updated_by, updated_at = now()`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.area,
                input.minutesPerDelivery,
                input.hourlyCostMicros,
                ctx.userId,
              ],
            );
          },
          async listRoutines() {
            const r = await c.query<RoutineDb>(
              `select ${ROUTINE_COLUMNS} from agent_routines where ${scope} and deleted_at is null order by next_run_at, id`,
              scopeArgs,
            );
            return r.rows.map(toRoutine);
          },
          async insertRoutine(input) {
            const agent = await c.query(`select 1 from agents where ${scope} and id = $4 and archived_at is null`, [
              ...scopeArgs,
              input.agentId,
            ]);
            if (agent.rowCount !== 1) return null;
            const r = await c.query<RoutineDb>(
              `insert into agent_routines (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, task, kind, at_time, weekday, every_hours, timezone,
                                           next_run_at, done_when, created_by, purpose)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) returning ${ROUTINE_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.agentId,
                input.task,
                input.kind,
                input.atTime,
                input.weekday,
                input.everyHours,
                input.timezone,
                input.nextRunAt,
                input.doneWhen === null ? null : JSON.stringify(input.doneWhen),
                ctx.userId,
                input.purpose ?? "task",
              ],
            );
            const row = r.rows[0];
            return row === undefined ? null : toRoutine(row);
          },
          async updateRoutine(id, patch) {
            await c.query(
              `update agent_routines set paused = $5, next_run_at = $6 where ${scope} and id = $4 and deleted_at is null`,
              [...scopeArgs, id, patch.paused, patch.nextRunAt],
            );
          },
          async deleteRoutine(id) {
            await c.query(`update agent_routines set deleted_at = now() where ${scope} and id = $4`, [
              ...scopeArgs,
              id,
            ]);
          },
          async listFiles(filter) {
            const r = await c.query<FileDb>(
              `select ${FILE_COLUMNS} from agent_files
                where ${scope} and deleted_at is null and ($4::uuid is null or agent_id = $4)
                  and ($5::text is null or name ilike '%' || $5 || '%' or content ilike '%' || $5 || '%')
                order by created_at desc, id limit 500`,
              [...scopeArgs, filter.agentId, filter.query],
            );
            return r.rows.map(toFileMeta);
          },
          async getFile(id) {
            const r = await c.query<FileDb & { content: string }>(
              `select ${FILE_COLUMNS}, content from agent_files where ${scope} and deleted_at is null and id = $4`,
              [...scopeArgs, id],
            );
            const row = r.rows[0];
            return row === undefined ? null : { ...toFileMeta(row), content: row.content };
          },
          async deleteFile(id) {
            const r = await c.query(
              `update agent_files set deleted_at = now() where ${scope} and id = $4 and deleted_at is null`,
              [...scopeArgs, id],
            );
            return (r.rowCount ?? 0) > 0;
          },
          async listMapEntities() {
            const r = await c.query<{ id: string; kind: EntityKind; name: string; created_at: Date }>(
              `select id, kind, name, created_at from map_entities where ${scope} order by kind, lower(name), id`,
              scopeArgs,
            );
            return r.rows.map((x) => ({ id: x.id, kind: x.kind, name: x.name, createdAt: x.created_at }));
          },
          async listMapFacts() {
            const r = await c.query<MapFactDb>(
              `select id, entity_id, text, ${RECEIPT_COLUMNS} from map_facts where ${scope} order by created_at, id`,
              scopeArgs,
            );
            return r.rows.map((x) => ({ id: x.id, entityId: x.entity_id, text: x.text, ...toReceipt(x) }));
          },
          async listMapLinks() {
            const r = await c.query<MapLinkDb>(
              `select id, from_id, to_id, relation, ${RECEIPT_COLUMNS} from map_links where ${scope} order by created_at, id`,
              scopeArgs,
            );
            return r.rows.map((x) => ({
              id: x.id,
              fromId: x.from_id,
              toId: x.to_id,
              relation: x.relation,
              ...toReceipt(x),
            }));
          },
          async upsertMapEntity(kind, name) {
            const find = async () =>
              (
                await c.query<{ id: string; kind: EntityKind; name: string; created_at: Date }>(
                  `select id, kind, name, created_at from map_entities
                    where ${scope} and kind = $4 and wwa_name_key(name) = wwa_name_key($5) order by created_at, id limit 1`,
                  [...scopeArgs, kind, name],
                )
              ).rows[0];
            let row = await find();
            if (row === undefined) {
              await c.query(
                `insert into map_entities (partner_id, enterprise_id, organization_id, workspace_id, environment, kind, name) values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing`,
                [ctx.partnerId, ctx.enterpriseId, ctx.organizationId, ctx.workspaceId, ctx.environment, kind, name],
              );
              row = await find();
            }
            if (row === undefined) throw new Error("entidade sem retorno");
            return { id: row.id, kind: row.kind, name: row.name, createdAt: row.created_at };
          },
          async insertMapFact(entityId, text) {
            const exists = await c.query(`select 1 from map_entities where ${scope} and id = $4`, [
              ...scopeArgs,
              entityId,
            ]);
            if ((exists.rowCount ?? 0) === 0) return null;
            const r = await c.query<MapFactDb>(
              `insert into map_facts (partner_id, enterprise_id, organization_id, workspace_id, environment, entity_id, text, status, source_kind, source_id)
               values ($1, $2, $3, $4, $5, $6, $7, 'accepted', 'person', $8)
               returning id, entity_id, text, ${RECEIPT_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                entityId,
                text,
                ctx.userId,
              ],
            );
            const x = r.rows[0];
            return x === undefined ? null : { id: x.id, entityId: x.entity_id, text: x.text, ...toReceipt(x) };
          },
          async insertMapLink(fromId, toId, relation) {
            const exists = await c.query<{ n: string }>(
              `select count(*) as n from map_entities where ${scope} and id in ($4, $5)`,
              [...scopeArgs, fromId, toId],
            );
            if (Number(exists.rows[0]?.n ?? 0) < 2) return null;
            const r = await c.query<MapLinkDb>(
              `insert into map_links (partner_id, enterprise_id, organization_id, workspace_id, environment, from_id, to_id, relation, status, source_kind, source_id)
               values ($1, $2, $3, $4, $5, $6, $7, $8, 'accepted', 'person', $9)
               on conflict (from_id, to_id, relation) do update
                 set status = 'accepted', source_kind = 'person', source_id = excluded.source_id, run_id = null, created_at = now()
                 where map_links.status = 'withdrawn'
               returning id, from_id, to_id, relation, ${RECEIPT_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                fromId,
                toId,
                relation,
                ctx.userId,
              ],
            );
            const x = r.rows[0];
            if (x === undefined) return "duplicate";
            return { id: x.id, fromId: x.from_id, toId: x.to_id, relation: x.relation, ...toReceipt(x) };
          },
          async decideMapItem(kind, id, decision) {
            const table = kind === "fact" ? "map_facts" : "map_links";
            const r = await c.query(
              `update ${table} set status = $5, decided_by = $6, decided_at = now()
                where ${scope} and id = $4 and status = 'proposed'`,
              [...scopeArgs, id, decision, ctx.userId],
            );
            return (r.rowCount ?? 0) > 0;
          },
          async getAgentDefaults() {
            const r = await c.query<{
              area: AgentArea;
              run_budget_micros: string | null;
              model_team: ModelTeam;
              review_deliveries: boolean;
              updated_at: Date;
            }>(
              `select area, run_budget_micros, model_team, review_deliveries, updated_at from agent_defaults where ${scope}`,
              scopeArgs,
            );
            const row = r.rows[0];
            return row === undefined
              ? {
                  area: "atendimento",
                  runBudgetMicros: null,
                  modelTeam: "balanced",
                  reviewDeliveries: false,
                  updatedAt: null,
                }
              : {
                  area: row.area,
                  runBudgetMicros: row.run_budget_micros === null ? null : Number(row.run_budget_micros),
                  modelTeam: row.model_team,
                  reviewDeliveries: row.review_deliveries,
                  updatedAt: row.updated_at,
                };
          },
          async setAgentDefaults(input) {
            const r = await c.query<{ updated_at: Date }>(
              `insert into agent_defaults (partner_id, enterprise_id, organization_id, workspace_id, environment, area, run_budget_micros, model_team,
                                           updated_by, review_deliveries)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
               on conflict (workspace_id, environment)
               do update set area = excluded.area, run_budget_micros = excluded.run_budget_micros,
                             model_team = excluded.model_team, review_deliveries = excluded.review_deliveries,
                             updated_by = excluded.updated_by, updated_at = now()
               returning updated_at`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.area,
                input.runBudgetMicros,
                input.modelTeam,
                ctx.userId,
                input.reviewDeliveries,
              ],
            );
            return { ...input, updatedAt: r.rows[0]?.updated_at ?? new Date() };
          },
          async setAgentRunBudget(agentId, runBudgetMicros) {
            const r = await c.query(`update agents set run_budget_micros = $5 where ${scope} and id = $4`, [
              ...scopeArgs,
              agentId,
              runBudgetMicros,
            ]);
            return (r.rowCount ?? 0) > 0;
          },
          async listMemories(filter) {
            const r = await c.query<MemoryRowDb>(
              `select ${MEMORY_COLUMNS} from agent_memories
                where ${scope} and deleted_at is null
                  and ($4::uuid is null or agent_id = $4)
                  and ($5::text is null or content ilike '%' || $5 || '%')
                order by created_at desc, id limit 200`,
              [...scopeArgs, filter.agentId, filter.query],
            );
            return r.rows.map(toMemory);
          },
          async insertMemory(agentId, content) {
            const agent = await c.query(`select 1 from agents where ${scope} and id = $4`, [...scopeArgs, agentId]);
            if ((agent.rowCount ?? 0) === 0) return null;
            const r = await c.query<MemoryRowDb>(
              `insert into agent_memories (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, content, source, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, 'person', $8) returning ${MEMORY_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                agentId,
                content,
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            return row === undefined ? null : toMemory(row);
          },
          async updateMemory(id, content) {
            const r = await c.query<MemoryRowDb>(
              `update agent_memories set content = $5, updated_at = now()
                where ${scope} and id = $4 and deleted_at is null returning ${MEMORY_COLUMNS}`,
              [...scopeArgs, id, content],
            );
            const row = r.rows[0];
            return row === undefined ? null : toMemory(row);
          },
          async pinMemory(id, pinned, max) {
            // Uma marcação por vez em cada agente: duas ao mesmo tempo não passam juntas do limite.
            const locked = await c.query<{ agent_id: string }>(
              `select a.id as agent_id from agents a
                 join agent_memories m on m.agent_id = a.id and m.id = $4 and m.deleted_at is null
                where a.workspace_id = $2 and m.organization_id = $1 and m.workspace_id = $2 and m.environment = $3 for no key update of a`,
              [...scopeArgs, id],
            );
            const agentId = locked.rows[0]?.agent_id;
            if (agentId === undefined) return null;
            const r = await c.query<MemoryRowDb>(
              `update agent_memories set pinned = $5
                where ${scope} and id = $4 and deleted_at is null
                  and (not $5 or char_length(content) + coalesce((select sum(char_length(o.content)) from agent_memories o
                       where o.agent_id = $6 and o.id <> $4 and o.pinned and o.deleted_at is null), 0) <= $7)
              returning ${MEMORY_COLUMNS}`,
              [...scopeArgs, id, pinned, agentId, max],
            );
            const row = r.rows[0];
            return row === undefined ? "full" : toMemory(row);
          },
          async deleteMemory(id) {
            const r = await c.query(
              `update agent_memories set deleted_at = now() where ${scope} and id = $4 and deleted_at is null`,
              [...scopeArgs, id],
            );
            return (r.rowCount ?? 0) > 0;
          },
          async forgetMemories(term) {
            const r = await c.query(
              `update agent_memories set deleted_at = now()
                where ${scope} and deleted_at is null and content ilike '%' || $4 || '%'`,
              [...scopeArgs, term],
            );
            return r.rowCount ?? 0;
          },
          async listOrgTables() {
            const r = await c.query<TableRowDb>(
              `select ${TABLE_COLUMNS} from org_tables t where ${scope} and archived_at is null order by lower(name), id`,
              scopeArgs,
            );
            return r.rows.map(toOrgTable);
          },
          async getOrgTable(id) {
            const r = await c.query<TableRowDb>(
              `select ${TABLE_COLUMNS} from org_tables t where ${scope} and archived_at is null and id = $4`,
              [...scopeArgs, id],
            );
            const row = r.rows[0];
            return row === undefined ? null : toOrgTable(row);
          },
          async insertOrgTable(input) {
            const taken = await c.query(
              `select 1 from org_tables where ${scope} and archived_at is null and lower(name) = lower($4)`,
              [...scopeArgs, input.name],
            );
            if ((taken.rowCount ?? 0) > 0) return "name_taken";
            const r = await c.query<TableRowDb>(
              `insert into org_tables (partner_id, enterprise_id, organization_id, workspace_id, environment, name, columns, owner_user_id)
               values ($1, $2, $3, $4, $5, $6, $7, $8)
               returning ${TABLE_COLUMNS.replaceAll("t.", "org_tables.")}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.name,
                JSON.stringify(input.columns),
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toOrgTable(row);
          },
          async updateOrgTableColumns(id, columns) {
            await c.query(`update org_tables set columns = $5 where ${scope} and id = $4`, [
              ...scopeArgs,
              id,
              JSON.stringify(columns),
            ]);
          },
          async setOrgTableGrant(tableId, teamId, access) {
            if (access === null) {
              await c.query(`delete from org_table_grants where ${scope} and table_id = $4 and team_id = $5`, [
                ...scopeArgs,
                tableId,
                teamId,
              ]);
              return;
            }
            await c.query(
              `insert into org_table_grants (partner_id, enterprise_id, organization_id, workspace_id, environment, table_id, team_id, access)
               values ($1, $2, $3, $4, $5, $6, $7, $8)
               on conflict (table_id, team_id) do update set access = excluded.access`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                tableId,
                teamId,
                access,
              ],
            );
          },
          async listOrgTableRows(tableId) {
            const r = await c.query<OrgRowDb>(
              `select ${ROW_COLUMNS} from org_table_rows where ${scope} and table_id = $4 and deleted_at is null
                order by created_at, id`,
              [...scopeArgs, tableId],
            );
            return r.rows.map(toOrgRow);
          },
          async insertOrgTableRow(tableId, data) {
            const r = await c.query<OrgRowDb>(
              `insert into org_table_rows (partner_id, enterprise_id, organization_id, workspace_id, environment, table_id, data, created_by_kind, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, 'person', $8) returning ${ROW_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                tableId,
                JSON.stringify(data),
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            await insertRowVersion(c, ctx, row.id, row.version, row.data, false);
            return toOrgRow(row);
          },
          async updateOrgTableRow(tableId, rowId, data) {
            const r = await c.query<OrgRowDb>(
              `update org_table_rows set data = data || $6, version = version + 1, updated_at = now()
                where ${scope} and table_id = $4 and id = $5 and deleted_at is null returning ${ROW_COLUMNS}`,
              [...scopeArgs, tableId, rowId, JSON.stringify(data)],
            );
            const row = r.rows[0];
            if (row === undefined) return null;
            await insertRowVersion(c, ctx, row.id, row.version, row.data, false);
            return toOrgRow(row);
          },
          async deleteOrgTableRow(tableId, rowId) {
            const r = await c.query<OrgRowDb>(
              `update org_table_rows set deleted_at = now(), version = version + 1, updated_at = now()
                where ${scope} and table_id = $4 and id = $5 and deleted_at is null returning ${ROW_COLUMNS}`,
              [...scopeArgs, tableId, rowId],
            );
            const row = r.rows[0];
            if (row === undefined) return false;
            await insertRowVersion(c, ctx, row.id, row.version, row.data, true);
            return true;
          },
          async listTableHistory(tableId) {
            const r = await c.query<{
              actor_id: string;
              actor_kind: "person" | "agent";
              action: string;
              at: Date;
              data: unknown;
            }>(
              `select actor_id, actor_kind, action, at, data from audit_log
                where ${scope} and target_type = 'org_table' and target_id = $4 order by at desc, id limit 100`,
              [...scopeArgs, tableId],
            );
            return r.rows.map((x) => ({
              actorId: x.actor_id,
              actorKind: x.actor_kind,
              action: x.action,
              at: x.at,
              data: x.data,
            }));
          },
          async listMyTeamIds() {
            const r = await c.query<{ team_id: string }>(
              `select tm.team_id from team_memberships tm join members m on m.id = tm.member_id
                where m.organization_id = $1 and m.user_id = $2`,
              [ctx.organizationId, ctx.userId],
            );
            return r.rows.map((x) => x.team_id);
          },
          async hasTeam(teamId) {
            const r = await c.query("select 1 from teams where organization_id = $1 and id = $2", [
              ctx.organizationId,
              teamId,
            ]);
            return (r.rowCount ?? 0) > 0;
          },
          async listParts(runId) {
            const r = await c.query<RunRow>(
              `select ${RUN_COLUMNS} from agent_runs
                where ${scope} and parent_run_id = $4 and parent_call_id is not null order by created_at, parent_part, id`,
              [...scopeArgs, runId],
            );
            return r.rows.map(toRun);
          },
          async listRuns(limit) {
            const r = await c.query<RunRow>(
              `select ${RUN_COLUMNS} from agent_runs where ${scope} order by created_at desc, id limit $4`,
              [...scopeArgs, limit],
            );
            return r.rows.map(toRun);
          },
          async getRun(id) {
            const run = (
              await c.query<RunRow>(`select ${RUN_COLUMNS} from agent_runs where ${scope} and id = $4`, [
                ...scopeArgs,
                id,
              ])
            ).rows[0];
            if (run === undefined) return null;
            const events = await c.query<{ seq: number; kind: string; data: unknown; created_at: Date }>(
              `select seq, kind, data, created_at from agent_run_events where ${scope} and run_id = $4 order by seq`,
              [...scopeArgs, id],
            );
            return {
              ...toRun(run),
              events: events.rows.map((e) => ({ seq: e.seq, kind: e.kind, data: e.data, at: e.created_at })),
            };
          },
          async requestCancel(id) {
            const r = await c.query(`update agent_runs set cancel_requested = true where ${scope} and id = $4`, [
              ...scopeArgs,
              id,
            ]);
            return r.rowCount === 1;
          },
          async listConversations(agentId) {
            const r = await c.query<ConversationRow>(
              `select ${CONVERSATION_COLUMNS} from agent_conversations
                where ${scope} and archived_at is null and ($4::uuid is null or agent_id = $4)
                order by created_at desc, id`,
              [...scopeArgs, agentId],
            );
            return r.rows.map(toConversation);
          },
          async insertConversation(input) {
            const agent = await c.query(`select 1 from agents where ${scope} and id = $4 and archived_at is null`, [
              ...scopeArgs,
              input.agentId,
            ]);
            if (agent.rowCount !== 1) return null;
            const r = await c.query<ConversationRow>(
              `insert into agent_conversations (partner_id, enterprise_id, organization_id, workspace_id, environment, agent_id, title,
                                                delivery, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning ${CONVERSATION_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.agentId,
                input.title,
                input.delivery,
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            return row === undefined ? null : toConversation(row);
          },
          async getConversation(id) {
            const r = await c.query<ConversationRow>(
              `select ${CONVERSATION_COLUMNS} from agent_conversations where ${scope} and id = $4`,
              [...scopeArgs, id],
            );
            const row = r.rows[0];
            return row === undefined ? null : toConversation(row);
          },
          async listConversationRuns(conversationId) {
            const r = await c.query<RunRow>(
              `select ${RUN_COLUMNS} from agent_runs where ${scope} and conversation_id = $4 order by created_at, id`,
              [...scopeArgs, conversationId],
            );
            return r.rows.map(toRun);
          },
          async listQueue(conversationId) {
            const r = await c.query<MessageRow>(
              `select ${MESSAGE_COLUMNS} from conversation_messages
                where ${scope} and conversation_id = $4 and status in ('queued', 'steer_pending')
                order by position, created_at, id`,
              [...scopeArgs, conversationId],
            );
            return r.rows.map(toMessage);
          },
          async activeConversationRun(conversationId) {
            const r = await c.query<RunRow>(
              `select ${RUN_COLUMNS} from agent_runs
                where ${scope} and conversation_id = $4 and status in ('queued', 'running', 'awaiting_approval')
                order by created_at limit 1`,
              [...scopeArgs, conversationId],
            );
            const row = r.rows[0];
            return row === undefined ? null : toRun(row);
          },
          async insertQueuedMessage(input) {
            // A trava da conversa põe as posições em fila (duas mensagens ao mesmo tempo não pegam a mesma posição).
            await c.query(`select 1 from agent_conversations where ${scope} and id = $4 for update`, [
              ...scopeArgs,
              input.conversationId,
            ]);
            const r = await c.query<MessageRow>(
              `insert into conversation_messages (partner_id, enterprise_id, organization_id, workspace_id, environment,
                                                  conversation_id, body, position, status, run_id, created_by, kind)
               values ($1, $2, $3, $4, $5, $6, $7,
                       (select coalesce(max(position), 0) + 1 from conversation_messages where conversation_id = $6),
                       $8, $9, $10, $11)
               returning ${MESSAGE_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.conversationId,
                input.body,
                input.status,
                input.runId,
                ctx.userId,
                input.kind ?? "inbound",
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toMessage(row);
          },
          async listAttentionRuns(since, limit) {
            const r = await c.query<RunRow & { agent_name: string }>(
              `select ${RUN_COLUMNS.split(", ")
                .map((col) => `r.${col}`)
                .join(", ")}, a.name as agent_name
                 from agent_runs r
                 join agents a on a.id = r.agent_id
                 left join members m on m.id = a.member_id
                where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3
                  and (r.status = 'awaiting_approval'
                       or (r.created_at >= $5 and r.parent_run_id is null and r.purpose = 'task'
                           and ((r.requester_chain -> 0 ->> 'kind' = 'person' and r.requester_chain -> 0 ->> 'id' = $4)
                                or m.responsible_user_id = $4::uuid)
                           and (r.status in ('escalated', 'failed')
                                or (r.status = 'completed' and r.closing = 'needs_review'
                                    and (r.routine_id is not null or r.review ->> 'outcome' <> 'approved')))
                           and not exists (select 1 from attention_seen s where s.run_id = r.id and s.user_id = $4::uuid)
                           and not exists (select 1 from agent_runs x
                                            where x.conversation_id = r.conversation_id and x.created_at > r.created_at)))
                order by (r.status = 'awaiting_approval') desc, r.created_at desc, r.id limit $6`,
              [...scopeArgs, ctx.userId, since, limit],
            );
            return r.rows.map((row) => ({ run: toRun(row), agentName: row.agent_name }));
          },
          async markAttentionSeen(runId) {
            const r = await c.query(
              `insert into attention_seen (partner_id, enterprise_id, organization_id, workspace_id, environment, user_id, run_id)
               select partner_id, enterprise_id, organization_id, workspace_id, environment, $5, id
                 from agent_runs where organization_id = $1 and workspace_id = $2 and environment = $3 and id = $4
               on conflict (user_id, run_id) do update set seen_at = attention_seen.seen_at`,
              [...scopeArgs, runId, ctx.userId],
            );
            return (r.rowCount ?? 0) > 0;
          },
          async mapProposals() {
            const r = await c.query<{ count: string; oldest: Date | null }>(
              `select count(*) as count, min(created_at) as oldest from (
                 select created_at from map_facts where ${scope} and status = 'proposed'
                 union all
                 select created_at from map_links where ${scope} and status = 'proposed') p`,
              scopeArgs,
            );
            return { count: Number(r.rows[0]?.count ?? 0), oldest: r.rows[0]?.oldest ?? null };
          },
          async listRunsRequestedBy(userId, limit) {
            const r = await c.query<RunRow & { agent_name: string; has_receipt: boolean }>(
              `select ${RUN_COLUMNS.split(", ")
                .map((col) => `r.${col}`)
                .join(", ")},
                      a.name as agent_name,
                      exists (select 1 from agent_run_events e where e.run_id = r.id and e.kind = 'receipt') as has_receipt
                 from agent_runs r join agents a on a.id = r.agent_id
                where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3
                  and r.requester_chain -> 0 ->> 'kind' = 'person' and r.requester_chain -> 0 ->> 'id' = $4
                order by r.created_at desc, r.id limit $5`,
              [...scopeArgs, userId, limit],
            );
            return r.rows.map((row) => ({ run: toRun(row), agentName: row.agent_name, hasReceipt: row.has_receipt }));
          },
          async listAgentStats() {
            const r = await c.query<{
              id: string;
              member_id: string | null;
              name: string;
              responsible_user_id: string | null;
              total: string;
              delivered: string;
              failed: string;
              escalated: string;
              active: string;
              waiting: string;
              spent: string;
              last_status: RunStatus | null;
              last_run_at: Date | null;
            }>(
              `select a.id, a.member_id, a.name, m.responsible_user_id,
                      count(r.id) as total,
                      count(r.id) filter (where r.status = 'completed') as delivered,
                      count(r.id) filter (where r.status = 'failed') as failed,
                      count(r.id) filter (where r.status = 'escalated') as escalated,
                      count(r.id) filter (where r.status in ('queued', 'running')) as active,
                      count(r.id) filter (where r.status = 'awaiting_approval') as waiting,
                      coalesce(sum(r.spent_micros), 0) as spent,
                      (select x.status from agent_runs x where x.agent_id = a.id order by x.created_at desc limit 1) as last_status,
                      max(r.created_at) as last_run_at
                 from agents a
                 left join members m on m.id = a.member_id
                 left join agent_runs r on r.agent_id = a.id
                where a.organization_id = $1 and a.workspace_id = $2 and a.environment = $3 and a.archived_at is null
                group by a.id, m.responsible_user_id
                order by a.created_at, a.id`,
              scopeArgs,
            );
            return r.rows.map((x) => ({
              agentId: x.id,
              memberId: x.member_id,
              name: x.name,
              responsibleUserId: x.responsible_user_id,
              total: Number(x.total),
              delivered: Number(x.delivered),
              failed: Number(x.failed),
              escalated: Number(x.escalated),
              active: Number(x.active),
              waiting: Number(x.waiting),
              spentMicros: Number(x.spent),
              lastStatus: x.last_status,
              lastRunAt: x.last_run_at,
            }));
          },
          async listMemberActivity() {
            const agentsRows = await c.query<{
              member_id: string;
              agent_id: string;
              current: string | null;
              in_progress: string;
              waiting: string;
              delivered_today: string;
            }>(
              `select a.member_id, a.id as agent_id,
                      (select r.input from agent_runs r where r.agent_id = a.id and r.status = 'running'
                        order by r.created_at desc limit 1) as current,
                      (select count(*) from agent_runs r where r.agent_id = a.id and r.status in ('queued', 'running')) as in_progress,
                      (select count(*) from agent_runs r where r.agent_id = a.id and r.status = 'awaiting_approval') as waiting,
                      (select count(*) from agent_runs r where r.agent_id = a.id and r.status = 'completed'
                          and r.finished_at >= date_trunc('day', now())) as delivered_today
                 from agents a
                where a.organization_id = $1 and a.workspace_id = $2 and a.environment = $3 and a.member_id is not null`,
              scopeArgs,
            );
            const peopleRows = await c.query<{
              member_id: string;
              current: string | null;
              in_progress: string;
              waiting: string;
              delivered_today: string;
            }>(
              `select m.id as member_id,
                      (select r.input from agent_runs r
                        where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3
                          and r.requester_chain -> 0 ->> 'id' = m.user_id::text and r.status in ('queued', 'running')
                        order by r.created_at desc limit 1) as current,
                      (select count(*) from agent_runs r
                        where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3
                          and r.requester_chain -> 0 ->> 'id' = m.user_id::text and r.status in ('queued', 'running')) as in_progress,
                      (select count(*) from agent_runs r
                        where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3
                          and r.requester_chain -> 0 ->> 'id' = m.user_id::text
                          and r.status in ('awaiting_approval', 'escalated')) as waiting,
                      (select count(*) from agent_runs r
                        where r.organization_id = $1 and r.workspace_id = $2 and r.environment = $3
                          and r.requester_chain -> 0 ->> 'id' = m.user_id::text and r.status = 'completed'
                          and r.finished_at >= date_trunc('day', now())) as delivered_today
                 from members m
                where m.organization_id = $1 and m.kind = 'person'`,
              scopeArgs,
            );
            return [
              ...agentsRows.rows.map((x) => ({
                memberId: x.member_id,
                kind: "agent" as const,
                agentId: x.agent_id,
                current: x.current,
                inProgress: Number(x.in_progress),
                waiting: Number(x.waiting),
                deliveredToday: Number(x.delivered_today),
              })),
              ...peopleRows.rows.map((x) => ({
                memberId: x.member_id,
                kind: "person" as const,
                agentId: null,
                current: x.current,
                inProgress: Number(x.in_progress),
                waiting: Number(x.waiting),
                deliveredToday: Number(x.delivered_today),
              })),
            ];
          },
          async listGalleryItems() {
            const items = await c.query<{
              id: string;
              slug: string;
              kind: "agent";
              area: string;
              publisher: string;
              title: Record<string, string>;
              summary: Record<string, string>;
            }>("select id, slug, kind, area, publisher, title, summary from gallery_items order by area, slug");
            const versions = await c.query<{
              id: string;
              item_id: string;
              version: string;
              package: GalleryVersionRecord["package"];
              package_hash: string;
              review_status: GalleryVersionRecord["reviewStatus"];
              review_reason: string | null;
              reviewed_by: string | null;
              reviewed_at: Date | null;
              changelog: Record<string, string>;
              recorded_runs: GalleryVersionRecord["recordedRuns"];
              created_at: Date;
            }>(
              `select id, item_id, version, package, package_hash, review_status, review_reason, reviewed_by, reviewed_at, changelog,
                      recorded_runs, created_at
                 from gallery_versions order by created_at, version`,
            );
            return items.rows.map((i) => ({
              id: i.id,
              slug: i.slug,
              kind: i.kind,
              area: i.area,
              publisher: i.publisher,
              title: i.title,
              summary: i.summary,
              versions: versions.rows
                .filter((v) => v.item_id === i.id)
                .map((v) => ({
                  id: v.id,
                  itemId: v.item_id,
                  version: v.version,
                  package: v.package,
                  packageHash: v.package_hash,
                  reviewStatus: v.review_status,
                  reviewReason: v.review_reason,
                  reviewedBy: v.reviewed_by,
                  reviewedAt: v.reviewed_at,
                  changelog: v.changelog,
                  recordedRuns: v.recorded_runs,
                  createdAt: v.created_at,
                })),
            }));
          },
          async insertGalleryInstallation(input) {
            const r = await c.query<InstallationRow>(
              `insert into gallery_installations (partner_id, enterprise_id, organization_id, workspace_id, environment, item_id,
                                                  version_id, version, package_hash, agent_id, permissions, installed_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning ${INSTALLATION_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.itemId,
                input.versionId,
                input.version,
                input.packageHash,
                input.agentId,
                JSON.stringify(input.permissions),
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toInstallation(row);
          },
          async listGalleryInstallations() {
            const r = await c.query<InstallationRow>(
              `select ${INSTALLATION_COLUMNS} from gallery_installations where ${scope} order by installed_at desc, id`,
              scopeArgs,
            );
            return r.rows.map(toInstallation);
          },
          async listMcpConnections() {
            const r = await c.query<McpConnectionRow>(
              `select ${MCP_CONNECTION_COLUMNS} from mcp_connections where ${scope} order by created_at desc, id`,
              scopeArgs,
            );
            return r.rows.map(toMcpConnection);
          },
          async insertMcpConnection(input) {
            const r = await c.query<McpConnectionRow>(
              `insert into mcp_connections (partner_id, enterprise_id, organization_id, workspace_id, environment, name, url, created_by,
                                            scope)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning ${MCP_CONNECTION_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.name,
                input.url,
                ctx.userId,
                input.scope,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toMcpConnection(row);
          },
          async getMcpConnection(id) {
            const r = await c.query<McpConnectionRow>(
              `select ${MCP_CONNECTION_COLUMNS} from mcp_connections where ${scope} and id = $4`,
              [...scopeArgs, id],
            );
            const row = r.rows[0];
            return row === undefined ? null : toMcpConnection(row);
          },
          async updateMcpConnection(id, patch) {
            const sets: string[] = [];
            const args: unknown[] = [...scopeArgs, id];
            const add = (column: string, value: unknown) => {
              args.push(value);
              sets.push(`${column} = $${args.length}`);
            };
            if (patch.status !== undefined) add("status", patch.status);
            if (patch.authSealed !== undefined) add("auth_sealed", patch.authSealed);
            if (patch.pendingSealed !== undefined) add("pending_sealed", patch.pendingSealed);
            if (patch.lastError !== undefined) add("last_error", patch.lastError);
            if (patch.checkedAt !== undefined) add("checked_at", patch.checkedAt);
            if (patch.consecutiveFailures !== undefined) add("consecutive_failures", patch.consecutiveFailures);
            if (patch.lastOkAt !== undefined) add("last_ok_at", patch.lastOkAt);
            if (sets.length === 0) return;
            await c.query(`update mcp_connections set ${sets.join(", ")} where ${scope} and id = $4`, args);
          },
          async listMcpTools(connectionId) {
            const r = await c.query<McpToolRow>(
              `select ${MCP_TOOL_COLUMNS} from mcp_tools
                where ${scope} and ($4::uuid is null or connection_id = $4) order by first_seen_at, name`,
              [...scopeArgs, connectionId],
            );
            return r.rows.map(toMcpTool);
          },
          async getMcpTool(id) {
            const r = await c.query<McpToolRow>(
              `select ${MCP_TOOL_COLUMNS} from mcp_tools where ${scope} and id = $4`,
              [...scopeArgs, id],
            );
            const row = r.rows[0];
            return row === undefined ? null : toMcpTool(row);
          },
          async insertMcpTool(input) {
            const r = await c.query<McpToolRow>(
              `insert into mcp_tools (partner_id, enterprise_id, organization_id, workspace_id, environment, connection_id, name,
                                      definition, definition_hash, undo)
               select $1, $2, $3, $4, $5, $6, $7, $8, $9, $10
                where exists (select 1 from mcp_connections where id = $6 and workspace_id = $4 and environment = $5)
               returning ${MCP_TOOL_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.connectionId,
                input.name,
                JSON.stringify(input.definition),
                input.definitionHash,
                input.undo,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("conexão MCP não encontrada");
            return toMcpTool(row);
          },
          async updateMcpTool(id, patch) {
            const sets: string[] = ["updated_at = now()"];
            const args: unknown[] = [...scopeArgs, id];
            const add = (column: string, value: unknown) => {
              args.push(value);
              sets.push(`${column} = $${args.length}`);
            };
            if (patch.definition !== undefined) add("definition", JSON.stringify(patch.definition));
            if (patch.definitionHash !== undefined) add("definition_hash", patch.definitionHash);
            if (patch.undo !== undefined) add("undo", patch.undo);
            if (patch.status !== undefined) add("status", patch.status);
            if (patch.pendingDefinition !== undefined)
              add(
                "pending_definition",
                patch.pendingDefinition === null ? null : JSON.stringify(patch.pendingDefinition),
              );
            if (patch.pendingHash !== undefined) add("pending_hash", patch.pendingHash);
            await c.query(`update mcp_tools set ${sets.join(", ")} where ${scope} and id = $4`, args);
          },
          async listExchanges(conversationId) {
            const r = await c.query<MessageRow>(
              `select ${MESSAGE_COLUMNS} from conversation_messages
                where ${scope} and conversation_id = $4 and status in ('held', 'sent')
                order by created_at, id`,
              [...scopeArgs, conversationId],
            );
            return r.rows.map(toMessage);
          },
          async listInbox() {
            const r = await c.query<
              ConversationRow & { last_run_id: string | null; waiting: string; last_activity_at: Date }
            >(
              `select ${CONVERSATION_COLUMNS.split(", ")
                .map((col) => `c.${col}`)
                .join(", ")},
                      (select x.id from agent_runs x where x.conversation_id = c.id order by x.created_at desc limit 1) as last_run_id,
                      (select count(*) from conversation_messages m
                        where m.conversation_id = c.id and m.status in ('held', 'queued')) as waiting,
                      greatest(c.created_at,
                               (select max(x.created_at) from agent_runs x where x.conversation_id = c.id),
                               (select max(m.created_at) from conversation_messages m where m.conversation_id = c.id))
                        as last_activity_at
                 from agent_conversations c
                where c.organization_id = $1 and c.workspace_id = $2 and c.environment = $3 and c.archived_at is null
                order by last_activity_at desc, c.id
                limit 100`,
              scopeArgs,
            );
            const ids = r.rows.map((row) => row.last_run_id).filter((id): id is string => id !== null);
            const runs =
              ids.length === 0
                ? []
                : (
                    await c.query<RunRow>(
                      `select ${RUN_COLUMNS} from agent_runs where ${scope} and id = any($4::uuid[])`,
                      [...scopeArgs, ids],
                    )
                  ).rows;
            return r.rows.map((row) => {
              const last = runs.find((x) => x.id === row.last_run_id);
              return {
                conversation: toConversation(row),
                lastRun: last === undefined ? null : toRun(last),
                waiting: Number(row.waiting),
                lastActivityAt: row.last_activity_at,
              };
            });
          },
          async setConversationHandler(id, handledBy) {
            const found = await c.query<{ handled_by: string | null }>(
              `select handled_by from agent_conversations where ${scope} and id = $4 for update`,
              [...scopeArgs, id],
            );
            const current = found.rows[0];
            if (current === undefined) return "not_found";
            if (
              handledBy !== null
                ? current.handled_by !== null || handledBy !== ctx.userId
                : current.handled_by !== ctx.userId
            )
              return "conflict";
            // A guarda do banco confere de novo e preenche handled_since.
            await c.query(`update agent_conversations set handled_by = $5 where ${scope} and id = $4`, [
              ...scopeArgs,
              id,
              handledBy,
            ]);
            return "ok";
          },
          async getQueuedMessage(id) {
            const r = await c.query<MessageRow>(
              `select ${MESSAGE_COLUMNS} from conversation_messages where ${scope} and id = $4`,
              [...scopeArgs, id],
            );
            const row = r.rows[0];
            return row === undefined ? null : toMessage(row);
          },
          async updateQueuedMessage(id, patch) {
            const r = await c.query(
              `update conversation_messages
                  set body = coalesce($5, body), position = coalesce($6, position), status = coalesce($7, status)
                where ${scope} and id = $4 and status = 'queued'`,
              [...scopeArgs, id, patch.body ?? null, patch.position ?? null, patch.status ?? null],
            );
            return r.rowCount === 1;
          },
          async listApprovals() {
            const r = await c.query<{
              id: string;
              run_id: string;
              call_id: string;
              tool: string;
              arguments: Record<string, unknown>;
              status: "pending" | "approved" | "refused";
              requested_at: Date;
              decided_by: string | null;
              decided_at: Date | null;
              review: CrossReview | null;
              conduct: ConductFinding | null;
            }>(
              `select a.id, a.run_id, a.call_id, a.tool, a.arguments, a.status, a.requested_at, a.decided_by, a.decided_at, a.conduct,
                      (select e.data from agent_run_events e
                        where e.run_id = a.run_id and e.kind = 'review' and e.data ->> 'callId' = a.call_id
                        order by e.seq desc limit 1) as review
                 from run_approvals a join agent_runs r on r.id = a.run_id
                where a.organization_id = $1 and a.workspace_id = $2 and a.environment = $3
                  and a.status = 'pending' and r.status = 'awaiting_approval'
                order by a.requested_at, a.id`,
              scopeArgs,
            );
            return r.rows.map((a) => ({
              id: a.id,
              runId: a.run_id,
              callId: a.call_id,
              tool: a.tool,
              arguments: a.arguments,
              status: a.status,
              requestedAt: a.requested_at,
              decidedBy: a.decided_by,
              decidedAt: a.decided_at,
              review: a.review,
              conduct: a.conduct,
            }));
          },
          async decideApproval(id, decision) {
            const current = await c.query<{ status: string }>(
              `select status from run_approvals where ${scope} and id = $4 for update`,
              [...scopeArgs, id],
            );
            const row = current.rows[0];
            if (row === undefined) return "not_found";
            if (row.status !== "pending") return "already_decided";
            await c.query(`update run_approvals set status = $5 where ${scope} and id = $4`, [
              ...scopeArgs,
              id,
              decision,
            ]);
            return "ok";
          },
          async listWebhookEndpoints() {
            const r = await c.query<{ id: string; url: string; events: string[]; active: boolean; created_at: Date }>(
              `select id, url, events, active, created_at from webhook_endpoints where ${scope} order by created_at desc, id`,
              scopeArgs,
            );
            return r.rows.map((e) => ({
              id: e.id,
              url: e.url,
              events: e.events,
              active: e.active,
              createdAt: e.created_at,
            }));
          },
          async insertWebhookEndpoint(input) {
            const r = await c.query<{ id: string; url: string; events: string[]; active: boolean; created_at: Date }>(
              `insert into webhook_endpoints (partner_id, enterprise_id, organization_id, workspace_id, environment, url, events,
                                              secret_sealed, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id, url, events, active, created_at`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.url,
                input.events,
                input.secretSealed,
                ctx.userId,
              ],
            );
            const e = r.rows[0];
            if (e === undefined) throw new Error("insert sem retorno");
            return { id: e.id, url: e.url, events: e.events, active: e.active, createdAt: e.created_at };
          },
          async deleteWebhookEndpoint(id) {
            const r = await c.query(`delete from webhook_endpoints where ${scope} and id = $4`, [...scopeArgs, id]);
            return r.rowCount === 1;
          },
          async listWebhookDeliveries(limit) {
            const r = await c.query<{
              id: string;
              endpoint_id: string;
              event_id: string;
              event_type: string;
              status: "pending" | "sending" | "delivered" | "failed";
              attempts: number;
              last_status_code: number | null;
              last_error: string | null;
              created_at: Date;
              delivered_at: Date | null;
            }>(
              `select id, endpoint_id, event_id, event_type, status, attempts, last_status_code, last_error, created_at, delivered_at
                 from webhook_deliveries where ${scope} order by created_at desc, id limit $4`,
              [...scopeArgs, limit],
            );
            return r.rows.map((d) => ({
              id: d.id,
              endpointId: d.endpoint_id,
              eventId: d.event_id,
              eventType: d.event_type,
              status: d.status,
              attempts: d.attempts,
              lastStatusCode: d.last_status_code,
              lastError: d.last_error,
              createdAt: d.created_at,
              deliveredAt: d.delivered_at,
            }));
          },
          async redeliverWebhook(id) {
            const r = await c.query(
              `update webhook_deliveries set status = 'pending', next_attempt_at = now() where ${scope} and id = $4`,
              [...scopeArgs, id],
            );
            return r.rowCount === 1;
          },
          async enqueueWebhookEvent(input) {
            await c.query(
              `insert into webhook_deliveries (partner_id, enterprise_id, organization_id, workspace_id, environment, endpoint_id,
                                               event_id, event_type, payload)
               select e.partner_id, e.enterprise_id, e.organization_id, e.workspace_id, e.environment, e.id, ev.id, $4,
                      jsonb_build_object('id', ev.id, 'type', $4::text, 'createdAt', now(), 'data', $5::jsonb)
                 from webhook_endpoints e cross join (select gen_random_uuid() as id) ev
                where ${scope.replaceAll("organization_id", "e.organization_id").replaceAll("workspace_id", "e.workspace_id").replaceAll("environment", "e.environment")}
                  and e.active and $4 = any(e.events)`,
              [...scopeArgs, input.type, JSON.stringify(input.data ?? null)],
            );
          },
          async listApiKeys() {
            const r = await c.query<ApiKeyRow>(
              `select ${API_KEY_COLUMNS} from api_keys where ${scope} order by created_at desc, id`,
              scopeArgs,
            );
            return r.rows.map(toApiKey);
          },
          async insertApiKey(input) {
            const r = await c.query<ApiKeyRow>(
              `insert into api_keys (partner_id, enterprise_id, organization_id, workspace_id, environment, name, prefix, secret_hash,
                                     scopes, created_by)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning ${API_KEY_COLUMNS}`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.name,
                input.prefix,
                input.secretHash,
                input.scopes,
                ctx.userId,
              ],
            );
            const row = r.rows[0];
            if (row === undefined) throw new Error("insert sem retorno");
            return toApiKey(row);
          },
          async revokeApiKey(id) {
            const r = await c.query(
              `update api_keys set revoked_at = now() where ${scope} and id = $4 and revoked_at is null`,
              [...scopeArgs, id],
            );
            return r.rowCount === 1;
          },
          async idempotencyBegin(input) {
            // Apaga registros vencidos (24 h) desta chave antes de decidir.
            await c.query(
              `delete from idempotency_records where ${scope} and api_key_id = $4 and created_at < now() - interval '24 hours'`,
              [...scopeArgs, input.apiKeyId],
            );
            const inserted = await c.query(
              `insert into idempotency_records (partner_id, enterprise_id, organization_id, workspace_id, environment, api_key_id,
                                                idempotency_key, request_hash)
               values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (api_key_id, idempotency_key) do nothing`,
              [
                ctx.partnerId,
                ctx.enterpriseId,
                ctx.organizationId,
                ctx.workspaceId,
                ctx.environment,
                input.apiKeyId,
                input.key,
                input.requestHash,
              ],
            );
            if (inserted.rowCount === 1) return { state: "new" as const };
            const found = (
              await c.query<{
                request_hash: string;
                status: string;
                response_status: number | null;
                response_body: unknown;
              }>(
                `select request_hash, status, response_status, response_body from idempotency_records
                  where ${scope} and api_key_id = $4 and idempotency_key = $5`,
                [...scopeArgs, input.apiKeyId, input.key],
              )
            ).rows[0];
            if (found === undefined || found.request_hash !== input.requestHash) return { state: "conflict" as const };
            if (found.status !== "done" || found.response_status === null) return { state: "pending" as const };
            return { state: "replay" as const, status: found.response_status, body: found.response_body };
          },
          async idempotencyFinish(input) {
            await c.query(
              `update idempotency_records set status = 'done', response_status = $6, response_body = $7
                where ${scope} and api_key_id = $4 and idempotency_key = $5`,
              [...scopeArgs, input.apiKeyId, input.key, input.status, JSON.stringify(input.body ?? null)],
            );
          },
          async idempotencyAbandon(input) {
            await c.query(
              `delete from idempotency_records where ${scope} and api_key_id = $4 and idempotency_key = $5 and status = 'pending'`,
              [...scopeArgs, input.apiKeyId, input.key],
            );
          },
          chargeCredits(input) {
            return billingOps(c, ctx.organizationId).charge({
              ...input,
              actorId: ctx.userId,
              workspaceId: ctx.workspaceId,
            });
          },
          refundCredits(input) {
            return billingOps(c, ctx.organizationId).refund({
              ...input,
              actorId: ctx.userId,
              workspaceId: ctx.workspaceId,
            });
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
                JSON.stringify(ctx.origin === undefined ? (entry.data ?? {}) : { ...entry.data, origin: ctx.origin }),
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
/**
 * Pessoa descartável para testes ponta a ponta (spec 129): cria a pessoa e a põe na organização como membro. Só fora de produção, pelo
 * papel dono, como a lista de identidades de desenvolvimento.
 */
export async function addDevMember(
  ownerConnectionString: string,
  input: { organizationId: string; name: string; email: string },
): Promise<{ id: string }> {
  const client = new pg.Client({ connectionString: ownerConnectionString });
  await client.connect();
  try {
    await client.query("begin");
    const user = await client.query<{ id: string }>(
      `insert into users (email, name, email_verified) values ($1, $2, true)
       on conflict (email) do update set name = excluded.name returning id`,
      [input.email, input.name],
    );
    const id = user.rows[0]?.id;
    if (id === undefined) throw new Error("pessoa sem id");
    await client.query(
      "insert into organization_members (organization_id, user_id, role) values ($1, $2, 'member') on conflict do nothing",
      [input.organizationId, id],
    );
    await client.query("commit");
    return { id };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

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
