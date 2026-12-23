import { createRouterClient, implement, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { contract, FILE_LIMIT } from "@wwa/contracts";
import {
  type AgentDefaults,
  type AgentRecord,
  type ApiKeyRecord,
  type AppEntry,
  type ApprovalRecord,
  type ArtifactComment,
  type ArtifactRecord,
  type Assignment,
  type AttentionItem,
  acceptMcpTool,
  activateAreas,
  addBrainFile,
  addBrainPage,
  addBrainSource,
  addColumn,
  addEntity,
  addLink,
  addMemory,
  addToTeam,
  agenda,
  approveClient,
  approveMiniApp,
  askBrain,
  askScout,
  assignFunction,
  attention,
  authorize,
  type BillingView,
  type BuilderDeps,
  type ClientConnection,
  type CompanyLookup,
  type ConductFinding,
  type ConductRule,
  type ConductTrial,
  type ConductView,
  type ConversationRecord,
  type CrossReview,
  callMiniApp,
  callPublicMiniApp,
  cancelRun,
  cancelWorkflowRun,
  changeRoutine,
  changeRow,
  changeWorkflow,
  checkAllMcp,
  commentArtifact,
  compileRule,
  conductInForce,
  confirmCheckout,
  connectMcp,
  connectModelVendor,
  connectPersonalMcp,
  correctMemory,
  createAgent,
  createApiKey,
  createConversation,
  createDepartment,
  createFunction,
  createNote,
  createOrganizationFromCompany,
  createProxyProfile,
  createRole,
  createRoutine,
  createSimulatedModel,
  createTable,
  createTeam,
  createWebhookEndpoint,
  createWorkflow,
  createWorkflowAddress,
  curateSignals,
  DEFAULT_MEMBER_ROLE,
  DEFAULT_TOOLS,
  type DocumentExporter,
  type DocumentReader,
  decideActionRequest,
  decideApproval,
  decideProposal,
  decidePublication,
  decideSignal,
  deleteDepartment,
  deleteFile,
  deleteFunction,
  deleteMemory,
  deleteRole,
  deleteTeam,
  deleteWebhookEndpoint,
  denyClient,
  disconnectModelVendor,
  doneForMe,
  draftAgent,
  EXPORTS,
  editQueuedMessage,
  emergencyStatus,
  exportArtifact,
  type FileMeta,
  Forbidden,
  finishActionRequest,
  finishMcpAuthorization,
  flagSignal,
  forgetEverywhere,
  type GalleryInstallationRecord,
  type GalleryItemRecord,
  type GalleryVersionRecord,
  getActionRequest,
  getAgentDefaults,
  getArtifact,
  getBilling,
  getBrain,
  getBrainPage,
  getConduct,
  getConversation,
  getDirectory,
  getFile,
  getGalleryItem,
  getMap,
  getMiniApp,
  getOnboarding,
  getReach,
  getRun,
  getSignals,
  getTable,
  getWorkflow,
  groupOf,
  type HealthPort,
  handleProviderEvent,
  type Identity,
  importSkillFile,
  importSkillLink,
  insights,
  installGalleryVersion,
  type KnowledgeSignal,
  type LiveTeam,
  latestApproved,
  listActionRequests,
  listAgentConnections,
  listAgents,
  listApiKeys,
  listApprovals,
  listArtifacts,
  listAssignments,
  listAudit,
  listClients,
  listConversations,
  listFiles,
  listFunctions,
  listGallery,
  listGalleryInstallations,
  listInbox,
  listMcp,
  listMembers,
  listMemories,
  listMiniApps,
  listNotes,
  listParts,
  listProxyProfiles,
  listRoles,
  listRuns,
  listSkills,
  listTables,
  listWebhooks,
  listWorkflows,
  liveTeam,
  type McpConnectionRecord,
  type McpDeps,
  type McpGateway,
  type McpToolRecord,
  type MemoryRecord,
  type MiniAppRecord,
  MODEL_TEAMS,
  type ModelDeps,
  type ModelEntry,
  type ModelGateway,
  type ModelPick,
  markSeen,
  memberActivity,
  modelOverview,
  moveQueuedMessage,
  myAgents,
  myPermissions,
  type OrgTableRecord,
  type OrgTableRow,
  offboardMember,
  openPublicMiniApp,
  type PaymentProvider,
  PERMISSIONS,
  type ProxyProfileRecord,
  type Publication,
  pendingGrant,
  pinMemory,
  publishConduct,
  type QueuedMessageRecord,
  type RoutineRecord,
  type RunDetail,
  type RunRecord,
  readCompany,
  receiveWorkflowEvent,
  recommendModels,
  redeliverWebhook,
  refreshMcp,
  releaseConversation,
  removeBrainSource,
  removeFromTeam,
  removeNote,
  removeProxyProfile,
  removeQueuedMessage,
  removeSkill,
  replyAsPerson,
  requestPublication,
  requestStatus,
  rereadBrainSource,
  resumeAgents,
  revertWorkflow,
  revokeApiKey,
  revokeClient,
  runRoutineNow,
  runSystemStatus,
  type SecretBox,
  SIMULATED_MODELS,
  type SignedReceipt,
  type SimulateDeps,
  type SkillCatalogPort,
  type SkillRecord,
  type StatusConfig,
  SYSTEM_ROLE_KEYS,
  SYSTEM_ROLES,
  saveConduct,
  saveWorkflow,
  scrapePage,
  searchAll,
  sendMessage,
  sendQueuedNow,
  setAgentBudget,
  setAgentConnections,
  setAgentDefaults,
  setAgentModel,
  setAgentProfile,
  setAgentReview,
  setAgentSkill,
  setDefaultTeam,
  setNightly,
  setRequireTwoFactor,
  setRoiBaseline,
  setTableAccess,
  setVisibilityRule,
  simulateWorkflow,
  startCheckout,
  startRun,
  startWorkflow,
  stopAgents,
  systemRoleRef,
  type TableAccess,
  type TeamOption,
  type TenancyError,
  type TenantContext,
  takeConversation,
  testProxyProfile,
  toolPrices,
  tryAgent,
  tryConduct,
  Unavailable,
  unassignFunction,
  undoSignal,
  updateDepartment,
  updateNote,
  verifyReceipt,
  type WebError,
  type WebhookDeliveryRecord,
  type WebhookEndpointRecord,
  type WebScraper,
  type WorkflowRecord,
  type WorkflowView,
} from "@wwa/core";
import { Effect } from "effect";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { PermissionRoute } from "./access.ts";
import { createAdminApi } from "./admin.ts";
import { createMcpServer, type McpServerOptions } from "./mcp-server.ts";
import { createPublicApi } from "./public.ts";
import type { TaskApiOptions } from "./tasks.ts";
import {
  identityOf,
  type Log,
  type RequestContext,
  runOrThrow,
  type TenancyDeps,
  tenantOf,
  toAuditEntry,
  toNote,
} from "./tenancy.ts";

export interface AppDeps {
  /** Tempos de espera da API de tarefas (spec 107); os testes encurtam. */
  readonly tasks?: TaskApiOptions;
  readonly ports: readonly HealthPort[];
  readonly config: StatusConfig;
  readonly log?: Log;
  /** Tenancy (spec 002). Sem ela, os procedimentos de workspace respondem SERVICE_UNAVAILABLE. */
  readonly tenancy?: TenancyDeps;
  /** Auth (spec 003): trata `/api/auth/*` e informa os logins sociais configurados. */
  readonly auth?: {
    readonly handler: (request: Request) => Promise<Response>;
    readonly providers: { readonly google: boolean; readonly microsoft: boolean; readonly phone: boolean };
  };
  /** Caixa de saída de desenvolvimento (só fora de produção). */
  readonly devOutbox?: {
    list(to?: string): readonly { id: number; to: string; subject: string; text: string; sentAt: Date }[];
  };
  /**
   * Cobrança (spec 005): provedor de pagamento e o endereço público do app (retorno do checkout). Sem provedor, `billing.checkout`
   * responde SERVICE_UNAVAILABLE; ver o plano e os créditos continua funcionando. `simulated` só fora de produção.
   */
  readonly billing?: {
    readonly provider: PaymentProvider;
    readonly publicUrl: string;
    readonly simulated?: { pay(sessionId: string): boolean; abandon(sessionId: string): boolean };
  };
  /** Servidor MCP do WWA+ (spec 116): o protocolo e o endereço público. Sem ele, `/mcp` não existe. */
  readonly mcpServer?: McpServerOptions;
  /** Gateway MCP (spec 127): cliente remoto, cofre dos tokens e a página da web que recebe o retorno do OAuth. */
  readonly mcp?: { readonly gateway: McpGateway; readonly box: SecretBox; readonly redirectUri: string };
  /** Fornecedores de modelo e o cofre das chaves (spec 131). Sem eles, só o modelo de demonstração. */
  readonly models?: { readonly gateway: ModelGateway; readonly box: SecretBox };
  /** Apps da criação guiada (spec 138). */
  readonly apps?: readonly AppEntry[];
  /** Exportação dos artefatos para formatos de escritório (spec 121). */
  readonly exporter?: DocumentExporter;
  /** Leitura dos arquivos do Cérebro (spec 097). Sem ela, `brain.addFile` responde SERVICE_UNAVAILABLE. */
  readonly reader?: DocumentReader;
  /** Catálogo de skills de fora: link e registros do mercado para o Batedor (specs 148 e 149). */
  readonly skills?: SkillCatalogPort;
  /** Leitura do CNPJ e do site no onboarding (spec 105). */
  readonly companies?: CompanyLookup;
  /** Chave pública Ed25519 dos recibos (spec 111), para conferir os recibos do diário; sem ela, `verified` volta `null`. */
  readonly receiptsPublicKey?: string;
  /** Webhooks de saída (spec 007): cofre para o segredo de assinatura e se aceita destino interno (só fora de produção). */
  readonly webhooks?: { readonly box: SecretBox; readonly allowInternal: boolean };
  /** Raspagem e cofre (spec 156). Sem eles, web.* e proxies.* respondem SERVICE_UNAVAILABLE. */
  readonly web?: { readonly scraper: WebScraper; readonly box: SecretBox };
}

const toProxyProfile = (p: ProxyProfileRecord) => ({
  id: p.id,
  name: p.name,
  kind: p.kind,
  host: p.host,
  port: p.port,
  hasCredentials: p.hasCredentials,
  isDefault: p.isDefault,
  createdAt: p.createdAt.toISOString(),
});

const toAssignment = (a: Assignment) => ({
  id: a.id,
  userId: a.userId,
  functionId: a.functionId,
  scope:
    a.scope.type === "workspace"
      ? { type: "workspace" as const, workspaceId: a.scope.workspaceId }
      : { type: "organization" as const },
  createdAt: a.createdAt.toISOString(),
});

const toAgent = (a: AgentRecord) => ({
  id: a.id,
  memberId: a.memberId,
  name: a.name,
  instructions: a.instructions,
  model: a.model,
  area: a.area,
  work: a.work,
  autonomy: a.autonomy,
  reviewDeliveries: a.reviewDeliveries,
  runBudgetUsd: a.runBudgetMicros === null ? null : a.runBudgetMicros / 1_000_000,
  pausedAt: a.pausedAt?.toISOString() ?? null,
  createdAt: a.createdAt.toISOString(),
});
const toMemory = (m: MemoryRecord) => ({
  ...m,
  createdAt: m.createdAt.toISOString(),
  updatedAt: m.updatedAt.toISOString(),
});
const toDefaults = (d: AgentDefaults) => ({
  area: d.area,
  runBudgetUsd: d.runBudgetMicros === null ? null : d.runBudgetMicros / 1_000_000,
  reviewDeliveries: d.reviewDeliveries,
  updatedAt: d.updatedAt?.toISOString() ?? null,
});
const toModelEntry = (e: ModelEntry) => ({
  id: e.id,
  vendor: e.vendor,
  name: e.name,
  class: e.class,
  price: {
    input: e.price.input,
    output: e.price.output,
    long: e.price.long === undefined ? null : { ...e.price.long },
  },
  contextTokens: e.contextTokens,
  fits: [...e.fits],
  source: e.source,
  retention30d: e.note === "retention_30d",
});
const toPick = (p: ModelPick) => ({
  id: p.entry.id,
  name: p.entry.name,
  vendor: p.entry.vendor,
  class: p.entry.class,
  effort: p.effort,
  reasons: [...p.reasons],
  taskCostUsd: p.taskCostMicros / 1_000_000,
  retention30d: p.entry.note === "retention_30d",
});
const toTeams = (teams: readonly TeamOption[]) =>
  teams.map((t) => ({ team: t.team, pick: t.pick === null ? null : toPick(t.pick) }));
const toRecommendation = (r: Effect.Success<ReturnType<typeof recommendModels>>) => ({
  demo: r.demo,
  teams: toTeams(r.teams),
  best: r.best.map((b) => ({
    entry: toModelEntry(b.entry),
    available: b.available,
    taskCostUsd: b.taskCostMicros / 1_000_000,
  })),
});
const toTable = (t: OrgTableRecord, access: TableAccess) => ({
  id: t.id,
  name: t.name,
  columns: t.columns.map((c) => ({ ...c })),
  ownerUserId: t.ownerUserId,
  createdAt: t.createdAt.toISOString(),
  grants: t.grants.map((g) => ({ ...g })),
  access,
});
const toTableRow = (r: OrgTableRow) => ({
  id: r.id,
  data: { ...r.data },
  version: r.version,
  createdByKind: r.createdByKind,
  createdBy: r.createdBy,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});
const toLive = (l: LiveTeam) => ({
  at: l.at.toISOString(),
  windowMinutes: l.windowMinutes,
  redacted: l.redacted,
  agents: l.agents.map((a) => ({ ...a, since: a.since?.toISOString() ?? null })),
  people: l.people.map((p) => ({ ...p })),
  edges: l.edges.map((e) => ({
    ...e,
    oldestWaitingAt: e.oldestWaitingAt?.toISOString() ?? null,
    lastAt: e.lastAt.toISOString(),
  })),
  indicators: { ...l.indicators },
});
const toArtifact = (a: ArtifactRecord) => ({
  ...a,
  createdAt: a.createdAt.toISOString(),
  updatedAt: a.updatedAt.toISOString(),
  exports: [...EXPORTS[a.kind]],
});
const toMiniApp = (a: MiniAppRecord) => ({
  id: a.id,
  agentId: a.agentId,
  runId: a.runId,
  title: a.title,
  currentVersion: a.currentVersion,
  approvedCapabilities: a.approvedCapabilities === null ? null : [...a.approvedCapabilities],
  createdAt: a.createdAt.toISOString(),
  updatedAt: a.updatedAt.toISOString(),
});
const toPublication = (p: Publication) => ({
  ...p,
  expiresAt: p.expiresAt.toISOString(),
  decidedAt: p.decidedAt?.toISOString() ?? null,
  createdAt: p.createdAt.toISOString(),
  findings: p.findings.map((f) => ({ ...f })),
});
const toArtifactComment = (c: ArtifactComment) => ({ ...c, createdAt: c.createdAt.toISOString() });
const toSkill = (s: SkillRecord) => ({
  ...s,
  tools: toolPrices(s.tools),
  permissions: [...s.permissions],
  findings: [...s.findings],
  agentIds: [...s.agentIds],
  createdAt: s.createdAt.toISOString(),
});
const toSignal = ({ runId: _run, attempts: _attempts, change, ...s }: KnowledgeSignal) => ({
  ...s,
  change:
    change === null
      ? null
      : {
          before: change.before,
          after: change.after,
          newFactId: change.newFactId,
          page: change.page,
          quote: change.quote,
          source: change.source,
          part: change.part,
        },
  createdAt: s.createdAt.toISOString(),
  updatedAt: s.updatedAt.toISOString(),
});
const toWorkflow = (w: WorkflowRecord) => ({
  id: w.id,
  name: w.name,
  version: w.version,
  definition: w.definition,
  activeVersion: w.activeVersion,
  simulatedVersion: w.simulatedVersion,
  nextRunAt: w.nextRunAt?.toISOString() ?? null,
  hasAddress: w.hasAddress,
  updatedAt: w.updatedAt.toISOString(),
});
const toWorkflowDetail = (v: WorkflowView) => ({
  ...toWorkflow(v.workflow),
  issues: v.issues,
  code: v.code,
  versions: v.versions.map((x) => ({
    version: x.version,
    name: x.name,
    createdBy: x.createdBy,
    createdAt: x.createdAt.toISOString(),
  })),
  runs: v.runs.map((r) => ({
    id: r.id,
    version: r.version,
    definition: r.definition,
    data: r.data,
    startedBy: r.startedBy,
    status: r.status,
    output: r.output,
    stop: r.stop,
    createdAt: r.createdAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    steps: r.steps.map((s) => ({ ...s })),
  })),
});
/** Só responde na simulação de um workspace sem modelo conectado (spec 139). */
const demoModel = createSimulatedModel();
const toRoutine = (r: RoutineRecord) => ({
  ...r,
  nextRunAt: r.nextRunAt.toISOString(),
  createdAt: r.createdAt.toISOString(),
});
const toFile = (f: FileMeta) => ({
  id: f.id,
  agentId: f.agentId,
  runId: f.runId,
  name: f.name,
  mime: f.mime,
  sizeBytes: f.sizeBytes,
  createdAt: f.createdAt.toISOString(),
});
const toRun = (r: RunRecord) => ({
  id: r.id,
  agentId: r.agentId,
  input: r.input,
  status: r.status,
  output: r.output,
  error: r.error,
  claims: r.claims,
  budgetMicros: r.budgetMicros,
  spentMicros: r.spentMicros,
  escalation: r.escalation === null ? null : { ...r.escalation },
  doneWhen: r.doneWhen === null ? null : { ...r.doneWhen },
  closing: r.closing,
  evidence: r.evidence === null ? null : { ...r.evidence },
  review: toReview(r.review),
  conversationId: r.conversationId,
  parentRunId: r.parentRunId,
  requesterChain: r.requesterChain.map((link) => ({ ...link })),
  routineId: r.routineId,
  createdAt: r.createdAt.toISOString(),
  finishedAt: r.finishedAt?.toISOString() ?? null,
});
/** O conteúdo original do turno (raciocínio cifrado do fornecedor) serve só para a próxima chamada e não sai da API. */
const withoutReplay = (data: unknown) => {
  if (data === null || typeof data !== "object" || !("replay" in data)) return data;
  const { replay: _replay, ...rest } = data;
  return rest;
};
const toRunDetail = async (r: RunDetail, receiptsPublicKey: string | undefined) => ({
  ...toRun(r),
  events: await Promise.all(
    r.events.map(async (e) => ({
      seq: e.seq,
      kind: e.kind,
      data: withoutReplay(e.data),
      at: e.at.toISOString(),
      verified:
        e.kind === "receipt" && receiptsPublicKey !== undefined
          ? await verifyReceipt(e.data as SignedReceipt, receiptsPublicKey)
          : null,
    })),
  ),
});
const toConversation = (c: ConversationRecord) => ({
  id: c.id,
  agentId: c.agentId,
  title: c.title,
  delivery: c.delivery,
  createdBy: c.createdBy,
  createdAt: c.createdAt.toISOString(),
  handledBy: c.handledBy,
  handledSince: c.handledSince?.toISOString() ?? null,
});
const toExchange = (m: QueuedMessageRecord) => ({
  id: m.id,
  kind: m.kind,
  body: m.body,
  createdBy: m.createdBy,
  createdAt: m.createdAt.toISOString(),
});
const toQueued = (m: QueuedMessageRecord) => ({
  id: m.id,
  body: m.body,
  position: m.position,
  status: m.status === "steer_pending" ? ("steer_pending" as const) : ("queued" as const),
  createdBy: m.createdBy,
  createdAt: m.createdAt.toISOString(),
});

const toMcpConnection = (c: McpConnectionRecord) => ({
  id: c.id,
  name: c.name,
  url: c.url,
  status: c.status,
  lastError: c.lastError,
  checkedAt: c.checkedAt?.toISOString() ?? null,
  createdAt: c.createdAt.toISOString(),
  scope: c.scope,
  createdBy: c.createdBy,
  consecutiveFailures: c.consecutiveFailures,
  lastOkAt: c.lastOkAt?.toISOString() ?? null,
});
const toMcpTool = (t: McpToolRecord) => ({
  id: t.id,
  connectionId: t.connectionId,
  name: t.name,
  description: t.definition.description,
  undo: t.undo,
  status: t.status,
  pendingDescription: t.pendingDefinition?.description ?? null,
  updatedAt: t.updatedAt.toISOString(),
});

const toGalleryVersion = (v: GalleryVersionRecord) => ({
  id: v.id,
  version: v.version,
  packageHash: v.packageHash,
  reviewStatus: v.reviewStatus,
  reviewReason: v.reviewReason,
  reviewedBy: v.reviewedBy,
  reviewedAt: v.reviewedAt?.toISOString() ?? null,
  changelog: { ...v.changelog },
  model: v.package.model,
  tools: [...v.package.tools],
  recordedRuns: Object.fromEntries(
    Object.entries(v.recordedRuns).map(([lang, runs]) => [
      lang,
      runs.map((r) => ({ input: r.input, steps: [...r.steps], output: r.output })),
    ]),
  ),
});
const toGalleryItem = (i: GalleryItemRecord) => {
  const latest = latestApproved(i);
  return {
    id: i.id,
    slug: i.slug,
    area: i.area,
    publisher: i.publisher,
    title: { ...i.title },
    summary: { ...i.summary },
    latest: latest === null ? null : toGalleryVersion(latest),
  };
};
const toReceipt = (r: GalleryInstallationRecord) => ({
  id: r.id,
  itemId: r.itemId,
  version: r.version,
  packageHash: r.packageHash,
  agentId: r.agentId,
  permissions: r.permissions.map((p) => ({ ...p })),
  installedBy: r.installedBy,
  installedAt: r.installedAt.toISOString(),
});

const toReview = (r: CrossReview | null) =>
  r === null
    ? null
    : {
        outcome: r.outcome,
        why: r.why,
        opinions: r.opinions.map((o) => ({
          vendor: o.vendor,
          model: o.requested,
          verdict: o.verdict,
          findings: [...o.findings],
        })),
      };
const findingOf = (f: ConductFinding) => ({ outcome: f.outcome, hits: f.hits.map((h) => ({ ...h })) });
const toFinding = (f: ConductFinding | null) => (f === null ? null : findingOf(f));
const toConductRule = ({ id, text, check }: ConductRule) => ({
  id,
  text,
  check:
    check.kind === "hours"
      ? { ...check, days: [...check.days] }
      : check.kind === "guidance"
        ? check
        : { ...check, about: [...check.about] },
});
const toConductTrial = (t: ConductTrial) => ({
  ...t,
  tried: t.tried.map((x) => ({ what: x.what, finding: findingOf(x.finding) })),
});
const toConduct = ({ current, published, scenarios, history, ready }: ConductView) => ({
  version: current?.version ?? 0,
  revision: current?.revision ?? 0,
  draft: current !== null && current.publishedAt === null,
  rules: (current?.rules ?? []).map(toConductRule),
  scenarios: scenarios.map((s) => {
    const trial = current?.trials[s.id];
    return { ...s, at: s.at?.toISOString() ?? null, trial: trial === undefined ? null : toConductTrial(trial) };
  }),
  publishedVersion: published?.version ?? null,
  ready,
  history: history.flatMap((v) =>
    v.publishedAt === null
      ? []
      : [{ version: v.version, rules: v.rules.map(toConductRule), publishedAt: v.publishedAt.toISOString() }],
  ),
});

const toApproval = (a: ApprovalRecord) => ({
  id: a.id,
  runId: a.runId,
  callId: a.callId,
  tool: a.tool,
  arguments: { ...a.arguments },
  requestedAt: a.requestedAt.toISOString(),
  review: toReview(a.review),
  conduct: toFinding(a.conduct),
});

const toApiKey = (k: ApiKeyRecord) => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  scopes: [...k.scopes],
  environment: k.environment,
  createdBy: k.createdBy,
  createdAt: k.createdAt.toISOString(),
  lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
  revokedAt: k.revokedAt?.toISOString() ?? null,
});

const toClient = (c: ClientConnection) => ({
  id: c.id,
  name: c.name,
  kind: c.kind,
  access: c.access,
  toolsets: [...c.toolsets],
  allowCleanup: c.allowCleanup,
  createdBy: c.createdBy,
  createdAt: c.createdAt.toISOString(),
  lastUsedAt: c.lastUsedAt?.toISOString() ?? null,
  revokedAt: c.revokedAt?.toISOString() ?? null,
});
/** Só o que a pessoa precisa conferir: a origem do site ou o esquema do aplicativo (`cursor://`). */
const returnAddress = (uri: string) => {
  const url = new URL(uri);
  return url.origin === "null" ? `${url.protocol}//${url.host}` : url.origin;
};
const toAttention = ({ at, ...i }: AttentionItem) =>
  i.kind === "approval"
    ? { ...i, at: at.toISOString(), approval: toApproval(i.approval) }
    : { ...i, at: at.toISOString() };
const personPermissions = (t: TenancyDeps, ctx: TenantContext) =>
  myPermissions(t.store, { userId: ctx.userId, via: "session" }, ctx);

const toEndpoint = (e: WebhookEndpointRecord) => ({
  id: e.id,
  url: e.url,
  events: [...e.events],
  active: e.active,
  createdAt: e.createdAt.toISOString(),
});
const toDelivery = (d: WebhookDeliveryRecord) => ({
  ...d,
  createdAt: d.createdAt.toISOString(),
  deliveredAt: d.deliveredAt?.toISOString() ?? null,
});

const toBillingView = (v: BillingView) => ({
  account: {
    planKey: v.account.planKey,
    holderUserId: v.account.holderUserId,
    status: v.account.status,
    provider: v.account.provider,
    cycleStart: v.account.cycleStart.toISOString(),
    cycleEnd: v.account.cycleEnd.toISOString(),
  },
  plans: v.plans.map((p) => ({ ...p, limits: { ...p.limits } })),
  balance: v.balance,
  ledger: v.ledger.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
});

const NO_MODELS: ModelGateway = {
  vendors: [],
  catalog: [],
  shared: [],
  checkKey: async () => ({ status: "unreachable" }),
  providers: () => [],
};

/** Monta a API: oRPC em `/rpc` (contratos de `@wwa/contracts`) e `GET /health` para orquestradores. */
export function createApp(deps: AppDeps): Hono {
  const os = implement(contract).$context<RequestContext>();
  const log = deps.log;
  const needTenancy = (): TenancyDeps => {
    if (deps.tenancy === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return deps.tenancy;
  };
  const needCompanies = (): CompanyLookup => {
    if (deps.companies === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return deps.companies;
  };
  const inTenant = <A>(
    route: PermissionRoute,
    headers: Headers,
    program: (t: TenancyDeps) => (ctx: TenantContext) => Effect.Effect<A, TenancyError | WebError>,
  ) => {
    const t = needTenancy();
    return runOrThrow(Effect.flatMap(tenantOf(t, headers, route), program(t)), log);
  };
  /** Regras da empresa (spec 073): valem na organização inteira, então quem só administra um workspace não muda. */
  const inConduct = <A>(
    route: PermissionRoute,
    headers: Headers,
    program: (t: TenancyDeps) => (ctx: TenantContext) => Effect.Effect<A, TenancyError | WebError>,
  ) =>
    inTenant(
      route,
      headers,
      (t) => (ctx) =>
        Effect.andThen(
          authorize(t.store, { userId: ctx.userId, via: "session" }, "conduct.manage", {
            organizationId: ctx.organizationId,
          }),
          program(t)(ctx),
        ),
    );
  /** Procedimentos da organização: o programa do core chama `authorize` com a permissão de `ROUTE_ACCESS`. */
  const asIdentity = <A>(
    headers: Headers,
    program: (t: TenancyDeps) => (identity: Identity) => Effect.Effect<A, TenancyError | WebError>,
  ) => {
    const t = needTenancy();
    return runOrThrow(Effect.flatMap(identityOf(t, headers), program(t)), log);
  };
  const needWeb = () => {
    if (deps.web === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return deps.web;
  };
  /** Gateway MCP (spec 127): sem cliente ou cofre configurado, responde SERVICE_UNAVAILABLE. */
  const withMcp = <A>(t: TenancyDeps, program: (m: McpDeps) => Effect.Effect<A, TenancyError | WebError>) =>
    deps.mcp === undefined
      ? Effect.fail(new Unavailable({ cause: "sem gateway MCP" }))
      : program({ store: t.store, ...deps.mcp });

  /** Fornecedores de modelo (spec 131). Sem cofre, a leitura mostra só a demonstração e a escrita responde SERVICE_UNAVAILABLE. */
  const modelReader = (t: TenancyDeps) => ({ store: t.store, gateway: deps.models?.gateway ?? NO_MODELS });
  const withModels = <A>(t: TenancyDeps, program: (m: ModelDeps) => Effect.Effect<A, TenancyError | WebError>) =>
    deps.models === undefined
      ? Effect.fail(new Unavailable({ cause: "sem cofre para as chaves de modelo" }))
      : program({ store: t.store, ...deps.models });
  const needMcpServer = () => {
    if (mcpServer === undefined) throw new ORPCError("SERVICE_UNAVAILABLE");
    return mcpServer;
  };
  const catalogIds = (deps.models?.gateway.catalog ?? []).map((e) => e.id);
  const builder = (t: TenancyDeps): BuilderDeps => ({
    ...(deps.models === undefined ? {} : { models: { store: t.store, ...deps.models } }),
    apps: deps.apps ?? [],
    fallbackArea: "administrativo",
  });

  const simulation = (t: TenancyDeps): SimulateDeps => ({ store: t.store, models: builder(t).models, demo: demoModel });

  const withCatalog = <A>(program: (c: SkillCatalogPort) => Effect.Effect<A, TenancyError | WebError>) =>
    deps.skills === undefined
      ? Effect.fail(new Unavailable({ cause: "sem catálogo de skills" }))
      : program(deps.skills);

  const router = os.router({
    system: {
      status: os.system.status.handler(() => runSystemStatus(deps.ports, deps.config)),
      echo: os.system.echo.handler(({ input }) => ({
        message: input.message,
        receivedAt: (deps.config.now?.() ?? new Date()).toISOString(),
      })),
    },
    auth: {
      providers: os.auth.providers.handler(() => ({
        google: deps.auth?.providers.google ?? false,
        microsoft: deps.auth?.providers.microsoft ?? false,
        phone: deps.auth?.providers.phone ?? false,
      })),
    },
    tenancy: {
      context: os.tenancy.context.handler(({ context }) => {
        const t = needTenancy();
        return runOrThrow(
          Effect.flatMap(identityOf(t, context.headers), (identity) => getReach(t.store, identity)),
          log,
        ).then((r) => ({
          user: { ...r.user },
          organizations: r.organizations.map((o) => ({
            ...o,
            supportAccess:
              o.supportAccess === null
                ? null
                : { until: o.supportAccess.until.toISOString(), reason: o.supportAccess.reason },
            enterprise: { ...o.enterprise },
            workspaces: o.workspaces.map((w) => ({ ...w })),
          })),
        }));
      }),
    },
    organizations: {
      setRequireTwoFactor: os.organizations.setRequireTwoFactor.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (identity) => setRequireTwoFactor(t.store, identity, input.organizationId, input.required),
        ),
      ),
      setVisibilityRule: os.organizations.setVisibilityRule.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (identity) => setVisibilityRule(t.store, identity, input.organizationId, input.rule),
        ),
      ),
    },
    notes: {
      list: os.notes.list.handler(async ({ context }) =>
        (await inTenant("notes.list", context.headers, (t) => (ctx) => listNotes(t.store, ctx))).map(toNote),
      ),
      create: os.notes.create.handler(async ({ context, input }) =>
        toNote(await inTenant("notes.create", context.headers, (t) => (ctx) => createNote(t.store, ctx, input))),
      ),
      update: os.notes.update.handler(async ({ context, input }) => {
        const patch = {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(input.body === undefined ? {} : { body: input.body }),
        };
        return toNote(
          await inTenant("notes.update", context.headers, (t) => (ctx) => updateNote(t.store, ctx, input.id, patch)),
        );
      }),
      remove: os.notes.remove.handler(({ context, input }) =>
        inTenant("notes.remove", context.headers, (t) => (ctx) => removeNote(t.store, ctx, input.id)),
      ),
    },
    audit: {
      list: os.audit.list.handler(async ({ context, input }) =>
        (await inTenant("audit.list", context.headers, (t) => (ctx) => listAudit(t.store, ctx, input.limit))).map(
          toAuditEntry,
        ),
      ),
    },
    web: {
      scrape: os.web.scrape.handler(async ({ context, input }) => {
        const web = needWeb();
        const result = await inTenant(
          "web.scrape",
          context.headers,
          (t) => (ctx) =>
            scrapePage({ store: t.store, ...web }, ctx, {
              url: input.url,
              proxyProfileId: input.proxyProfileId,
              timeoutMs: input.timeoutMs,
            }),
        );
        return { ...result, links: { internal: [...result.links.internal], external: [...result.links.external] } };
      }),
    },
    proxies: {
      list: os.proxies.list.handler(async ({ context }) =>
        (await inTenant("proxies.list", context.headers, (t) => (ctx) => listProxyProfiles(t.store, ctx))).map(
          toProxyProfile,
        ),
      ),
      create: os.proxies.create.handler(async ({ context, input }) => {
        const web = needWeb();
        return toProxyProfile(
          await inTenant(
            "proxies.create",
            context.headers,
            (t) => (ctx) => createProxyProfile({ store: t.store, box: web.box }, ctx, input),
          ),
        );
      }),
      remove: os.proxies.remove.handler(({ context, input }) =>
        inTenant("proxies.remove", context.headers, (t) => (ctx) => removeProxyProfile(t.store, ctx, input.id)),
      ),
      test: os.proxies.test.handler(({ context, input }) => {
        const web = needWeb();
        return inTenant(
          "proxies.test",
          context.headers,
          (t) => (ctx) => testProxyProfile({ store: t.store, ...web }, ctx, input.id),
        );
      }),
    },
    authz: {
      me: os.authz.me.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (identity) =>
            Effect.map(
              myPermissions(t.store, identity, {
                organizationId: input.organizationId,
                workspaceId: input.workspaceId,
              }),
              (permissions) => ({ permissions: [...permissions] }),
            ),
        ),
      ),
      catalog: os.authz.catalog.handler(({ context }) =>
        asIdentity(
          context.headers,
          () => () =>
            Effect.succeed({
              permissions: [...PERMISSIONS],
              systemRoles: SYSTEM_ROLE_KEYS.map((key) => ({
                key,
                ref: systemRoleRef(key),
                permissions: [...SYSTEM_ROLES[key]],
              })),
              defaultMemberRole: DEFAULT_MEMBER_ROLE,
            }),
        ),
      ),
    },
    roles: {
      list: os.roles.list.handler(async ({ context, input }) =>
        (await asIdentity(context.headers, (t) => (i) => listRoles(t.store, i, input.organizationId))).map((r) => ({
          ...r,
          permissions: [...r.permissions],
        })),
      ),
      create: os.roles.create.handler(async ({ context, input }) => {
        const role = await asIdentity(
          context.headers,
          (t) => (i) =>
            createRole(t.store, i, input.organizationId, { name: input.name, permissions: input.permissions }),
        );
        return { ...role, permissions: [...role.permissions] };
      }),
      remove: os.roles.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteRole(t.store, i, input.organizationId, input.id)),
      ),
    },
    functions: {
      list: os.functions.list.handler(async ({ context, input }) =>
        (await asIdentity(context.headers, (t) => (i) => listFunctions(t.store, i, input.organizationId))).map((f) => ({
          ...f,
          roles: [...f.roles],
        })),
      ),
      create: os.functions.create.handler(async ({ context, input }) => {
        const fn = await asIdentity(
          context.headers,
          (t) => (i) => createFunction(t.store, i, input.organizationId, { name: input.name, roles: input.roles }),
        );
        return { ...fn, roles: [...fn.roles] };
      }),
      remove: os.functions.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteFunction(t.store, i, input.organizationId, input.id)),
      ),
    },
    assignments: {
      list: os.assignments.list.handler(async ({ context, input }) =>
        (await asIdentity(context.headers, (t) => (i) => listAssignments(t.store, i, input.organizationId))).map(
          toAssignment,
        ),
      ),
      create: os.assignments.create.handler(async ({ context, input }) =>
        toAssignment(
          await asIdentity(
            context.headers,
            (t) => (i) =>
              assignFunction(t.store, i, input.organizationId, {
                userId: input.userId,
                functionId: input.functionId,
                scope: input.scope,
              }),
          ),
        ),
      ),
      remove: os.assignments.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => unassignFunction(t.store, i, input.organizationId, input.id)),
      ),
    },
    directory: {
      get: os.directory.get.handler(async ({ context, input }) => {
        const d = await asIdentity(context.headers, (t) => (i) => getDirectory(t.store, i, input.organizationId));
        return {
          visibilityRule: d.visibilityRule,
          members: d.members.map((m) => ({ ...m })),
          departments: d.departments.map((x) => ({ ...x })),
          teams: d.teams.map((x) => ({ ...x })),
          memberships: d.memberships.map((x) => ({ ...x })),
        };
      }),
    },
    departments: {
      create: os.departments.create.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            createDepartment(t.store, i, input.organizationId, { name: input.name, parentId: input.parentId }),
        ),
      ),
      update: os.departments.update.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            updateDepartment(t.store, i, input.organizationId, {
              id: input.id,
              ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
              ...(input.leadMemberId === undefined ? {} : { leadMemberId: input.leadMemberId }),
            }),
        ),
      ),
      remove: os.departments.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteDepartment(t.store, i, input.organizationId, input.id)),
      ),
    },
    teams: {
      create: os.teams.create.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            createTeam(t.store, i, input.organizationId, { name: input.name, departmentId: input.departmentId }),
        ),
      ),
      remove: os.teams.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => deleteTeam(t.store, i, input.organizationId, input.id)),
      ),
    },
    memberships: {
      add: os.memberships.add.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            addToTeam(t.store, i, input.organizationId, {
              teamId: input.teamId,
              memberId: input.memberId,
              role: input.role,
            }),
        ),
      ),
      remove: os.memberships.remove.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => removeFromTeam(t.store, i, input.organizationId, input.id)),
      ),
    },
    billing: {
      get: os.billing.get.handler(async ({ context, input }) =>
        toBillingView(await asIdentity(context.headers, (t) => (i) => getBilling(t.store, i, input.organizationId))),
      ),
      checkout: os.billing.checkout.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            Effect.gen(function* () {
              // Permissão antes de tudo: sem billing.manage é FORBIDDEN mesmo sem provedor configurado.
              yield* authorize(t.store, i, "billing.manage", { organizationId: input.organizationId });
              const billing = deps.billing;
              if (billing === undefined)
                return yield* Effect.fail(new Unavailable({ cause: "sem provedor de pagamento" }));
              const reach = yield* getReach(t.store, i);
              const session = yield* startCheckout(t.store, billing.provider, i, input.organizationId, {
                planKey: input.planKey,
                holderEmail: reach.user.email,
                successUrl: `${billing.publicUrl}/billing`,
                cancelUrl: `${billing.publicUrl}/billing?canceled=1`,
              });
              return { url: session.url };
            }),
        ),
      ),
      confirm: os.billing.confirm.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (i) =>
            Effect.gen(function* () {
              yield* authorize(t.store, i, "billing.manage", { organizationId: input.organizationId });
              const billing = deps.billing;
              if (billing === undefined)
                return yield* Effect.fail(new Unavailable({ cause: "sem provedor de pagamento" }));
              return yield* confirmCheckout(t.store, billing.provider, i, input.organizationId, input.sessionId);
            }),
        ),
      ),
    },
    apiKeys: {
      list: os.apiKeys.list.handler(async ({ context }) =>
        (await inTenant("apiKeys.list", context.headers, (t) => (ctx) => listApiKeys(t.store, ctx))).map(toApiKey),
      ),
      create: os.apiKeys.create.handler(async ({ context, input }) => {
        const created = await inTenant(
          "apiKeys.create",
          context.headers,
          (t) => (ctx) => createApiKey(t.store, ctx, input),
        );
        return { key: toApiKey(created.key), secret: created.secret };
      }),
      revoke: os.apiKeys.revoke.handler(({ context, input }) =>
        inTenant("apiKeys.revoke", context.headers, (t) => (ctx) => revokeApiKey(t.store, ctx, input.id)),
      ),
    },
    webhooks: {
      list: os.webhooks.list.handler(async ({ context }) => {
        const r = await inTenant("webhooks.list", context.headers, (t) => (ctx) => listWebhooks(t.store, ctx));
        return { endpoints: r.endpoints.map(toEndpoint), deliveries: r.deliveries.map(toDelivery) };
      }),
      create: os.webhooks.create.handler(async ({ context, input }) => {
        const hooks = deps.webhooks;
        const created = await inTenant(
          "webhooks.create",
          context.headers,
          (t) => (ctx) =>
            hooks === undefined
              ? Effect.fail(new Unavailable({ cause: "sem cofre para webhooks" }))
              : createWebhookEndpoint(
                  { store: t.store, box: hooks.box, allowInternal: hooks.allowInternal },
                  ctx,
                  input,
                ),
        );
        return { endpoint: toEndpoint(created.endpoint), secret: created.secret };
      }),
      remove: os.webhooks.remove.handler(({ context, input }) =>
        inTenant("webhooks.remove", context.headers, (t) => (ctx) => deleteWebhookEndpoint(t.store, ctx, input.id)),
      ),
      redeliver: os.webhooks.redeliver.handler(({ context, input }) =>
        inTenant("webhooks.redeliver", context.headers, (t) => (ctx) => redeliverWebhook(t.store, ctx, input.id)),
      ),
    },
    agents: {
      list: os.agents.list.handler(async ({ context }) => {
        const { agents, connections } = await inTenant(
          "agents.list",
          context.headers,
          (t) => (ctx) =>
            Effect.all({ agents: listAgents(t.store, ctx), connections: listAgentConnections(t.store, ctx) }),
        );
        return {
          agents: agents.map(toAgent),
          models: [
            ...["default", ...MODEL_TEAMS].map((team) => `team/${team}`),
            ...catalogIds,
            ...SIMULATED_MODELS.map((m) => m.id),
          ],
          connections: connections.map((k) => ({ ...k })),
          tools: DEFAULT_TOOLS.map((tool) => ({ name: tool.spec.name, undo: tool.spec.undo ?? "none" })),
        };
      }),
      create: os.agents.create.handler(async ({ context, input }) =>
        toAgent(
          await inTenant(
            "agents.create",
            context.headers,
            (t) => (ctx) => createAgent(t.store, ctx, input, catalogIds),
          ),
        ),
      ),
      setProfile: os.agents.setProfile.handler(({ context, input }) =>
        inTenant("agents.setProfile", context.headers, (t) => (ctx) => setAgentProfile(t.store, ctx, input)),
      ),
      setReview: os.agents.setReview.handler(async ({ context, input }) =>
        toAgent(
          await inTenant("agents.setReview", context.headers, (t) => (ctx) => setAgentReview(t.store, ctx, input)),
        ),
      ),
      setModel: os.agents.setModel.handler(async ({ context, input }) =>
        toAgent(
          await inTenant(
            "agents.setModel",
            context.headers,
            (t) => (ctx) => setAgentModel(t.store, ctx, input, catalogIds),
          ),
        ),
      ),
      setConnections: os.agents.setConnections.handler(({ context, input }) =>
        inTenant("agents.setConnections", context.headers, (t) => (ctx) => setAgentConnections(t.store, ctx, input)),
      ),
      draft: os.agents.draft.handler(async ({ context, input }) => {
        const { draft, recommendation } = await inTenant(
          "agents.draft",
          context.headers,
          (t) => (ctx) =>
            Effect.gen(function* () {
              const draft = yield* draftAgent(builder(t), ctx, input);
              const recommendation = yield* recommendModels(modelReader(t), ctx, {
                area: draft.area,
                work: draft.work,
                team: draft.answers.style,
              });
              return { draft, recommendation };
            }),
        );
        return {
          ...draft,
          does: [...draft.does],
          firstTasks: [...draft.firstTasks],
          questions: draft.questions.map((q) => ({ ...q, options: [...q.options] })),
          appIds: [...draft.appIds],
          recommendation: toRecommendation(recommendation),
        };
      }),
      try: os.agents.try.handler(async ({ context, input }) => {
        const r = await inTenant("agents.try", context.headers, (t) => (ctx) => tryAgent(builder(t), ctx, input));
        return {
          reply: r.reply,
          pick: r.pick === null ? null : toPick(r.pick),
          model: r.model,
          costUsd: r.costMicros / 1_000_000,
        };
      }),
    },
    models: {
      overview: os.models.overview.handler(async ({ context }) => {
        const v = await inTenant(
          "models.overview",
          context.headers,
          (t) => (ctx) => modelOverview(modelReader(t), ctx),
        );
        return {
          demo: v.demo,
          defaultTeam: v.defaultTeam,
          vendors: v.vendors.map((x) => ({
            id: x.id,
            name: x.name,
            country: x.country,
            keyUrl: x.keyUrl,
            gateway: x.gateway === true,
            connection:
              x.connection === null
                ? null
                : { keyHint: x.connection.keyHint, checkedAt: x.connection.checkedAt.toISOString() },
            shared: x.shared,
            served: x.served,
          })),
          catalog: v.catalog.map((e) => ({ ...toModelEntry(e), available: e.available })),
          agents: v.agents.map(({ agent, pick, teams }) => ({
            id: agent.id,
            name: agent.name,
            area: agent.area,
            model: agent.model,
            pick: pick === null ? null : toPick(pick),
            teams: toTeams(teams),
          })),
        };
      }),
      recommend: os.models.recommend.handler(async ({ context, input }) =>
        toRecommendation(
          await inTenant(
            "models.recommend",
            context.headers,
            (t) => (ctx) => recommendModels(modelReader(t), ctx, { ...input, work: input.work ?? null }),
          ),
        ),
      ),
      connect: os.models.connect.handler(({ context, input }) =>
        inTenant(
          "models.connect",
          context.headers,
          (t) => (ctx) => withModels(t, (m) => connectModelVendor(m, ctx, input)),
        ),
      ),
      disconnect: os.models.disconnect.handler(({ context, input }) =>
        inTenant(
          "models.disconnect",
          context.headers,
          (t) => (ctx) => disconnectModelVendor(t.store, ctx, input.vendor),
        ),
      ),
      setDefaultTeam: os.models.setDefaultTeam.handler(({ context, input }) =>
        inTenant("models.setDefaultTeam", context.headers, (t) => (ctx) => setDefaultTeam(t.store, ctx, input.team)),
      ),
    },
    runs: {
      list: os.runs.list.handler(async ({ context }) =>
        (await inTenant("runs.list", context.headers, (t) => (ctx) => listRuns(t.store, ctx))).map(toRun),
      ),
      start: os.runs.start.handler(async ({ context, input }) =>
        toRun(await inTenant("runs.start", context.headers, (t) => (ctx) => startRun(t.store, ctx, input))),
      ),
      get: os.runs.get.handler(async ({ context, input }) =>
        toRunDetail(
          await inTenant("runs.get", context.headers, (t) => (ctx) => getRun(t.store, ctx, input.id)),
          deps.receiptsPublicKey,
        ),
      ),
      cancel: os.runs.cancel.handler(({ context, input }) =>
        inTenant("runs.cancel", context.headers, (t) => (ctx) => cancelRun(t.store, ctx, input.id)),
      ),
      parts: os.runs.parts.handler(async ({ context, input }) =>
        (await inTenant("runs.parts", context.headers, (t) => (ctx) => listParts(t.store, ctx, input.id))).map(toRun),
      ),
    },
    conversations: {
      list: os.conversations.list.handler(async ({ context, input }) =>
        (
          await inTenant(
            "conversations.list",
            context.headers,
            (t) => (ctx) => listConversations(t.store, ctx, input.agentId ?? null),
          )
        ).map(toConversation),
      ),
      create: os.conversations.create.handler(async ({ context, input }) =>
        toConversation(
          await inTenant(
            "conversations.create",
            context.headers,
            (t) => (ctx) => createConversation(t.store, ctx, input),
          ),
        ),
      ),
      get: os.conversations.get.handler(async ({ context, input }) => {
        const view = await inTenant(
          "conversations.get",
          context.headers,
          (t) => (ctx) => getConversation(t.store, ctx, input.id),
        );
        return {
          conversation: toConversation(view.conversation),
          runs: view.runs.map(toRun),
          queue: view.queue.map(toQueued),
          exchanges: view.exchanges.map(toExchange),
        };
      }),
      send: os.conversations.send.handler(({ context, input }) =>
        inTenant("conversations.send", context.headers, (t) => (ctx) => sendMessage(t.store, ctx, input)),
      ),
      editMessage: os.conversations.editMessage.handler(({ context, input }) =>
        inTenant("conversations.editMessage", context.headers, (t) => (ctx) => editQueuedMessage(t.store, ctx, input)),
      ),
      moveMessage: os.conversations.moveMessage.handler(({ context, input }) =>
        inTenant("conversations.moveMessage", context.headers, (t) => (ctx) => moveQueuedMessage(t.store, ctx, input)),
      ),
      removeMessage: os.conversations.removeMessage.handler(({ context, input }) =>
        inTenant(
          "conversations.removeMessage",
          context.headers,
          (t) => (ctx) => removeQueuedMessage(t.store, ctx, input.id),
        ),
      ),
      sendNow: os.conversations.sendNow.handler(({ context, input }) =>
        inTenant("conversations.sendNow", context.headers, (t) => (ctx) => sendQueuedNow(t.store, ctx, input.id)),
      ),
    },
    miniApps: {
      list: os.miniApps.list.handler(async ({ context }) =>
        (await inTenant("miniApps.list", context.headers, (t) => (ctx) => listMiniApps(t.store, ctx))).map(toMiniApp),
      ),
      get: os.miniApps.get.handler(async ({ context, input }) => {
        const r = await inTenant("miniApps.get", context.headers, (t) => (ctx) => getMiniApp(t.store, ctx, input.id));
        return {
          app: toMiniApp(r.app),
          approved: r.approved,
          versions: r.versions.map((v) => ({
            version: v.version,
            source: v.source,
            capabilities: [...v.capabilities],
            note: v.note,
            createdAt: v.createdAt.toISOString(),
          })),
          publications: r.publications.map(toPublication),
        };
      }),
      approve: os.miniApps.approve.handler(async ({ context, input }) => {
        const r = await inTenant(
          "miniApps.approve",
          context.headers,
          (t) => (ctx) => approveMiniApp(t.store, ctx, input.id),
        );
        return r === null ? null : toMiniApp(r);
      }),
      call: os.miniApps.call.handler(({ context, input }) =>
        inTenant(
          "miniApps.call",
          context.headers,
          (t) => (ctx) =>
            callMiniApp(t.store, ctx, {
              id: input.id,
              capability: input.capability,
              method: input.method,
              args: input.args,
            }),
        ),
      ),
      publish: os.miniApps.publish.handler(async ({ context, input }) =>
        toPublication(
          await inTenant("miniApps.publish", context.headers, (t) => (ctx) => requestPublication(t.store, ctx, input)),
        ),
      ),
      decide: os.miniApps.decide.handler(async ({ context, input }) =>
        toPublication(
          await inTenant("miniApps.decide", context.headers, (t) => (ctx) => decidePublication(t.store, ctx, input)),
        ),
      ),
      openPublic: os.miniApps.openPublic.handler(async ({ input }) => {
        const app = await runOrThrow(openPublicMiniApp(needTenancy().store, input.token), log);
        return { ...app, capabilities: [...app.capabilities], expiresAt: app.expiresAt.toISOString() };
      }),
      callPublic: os.miniApps.callPublic.handler(({ input }) =>
        runOrThrow(
          callPublicMiniApp(needTenancy().store, {
            token: input.token,
            capability: input.capability,
            method: input.method,
            args: input.args,
          }),
          log,
        ),
      ),
    },
    onboarding: {
      preview: os.onboarding.preview.handler(({ context, input }) =>
        asIdentity(context.headers, () => () => readCompany(needCompanies(), input)),
      ),
      create: os.onboarding.create.handler(({ context, input }) =>
        asIdentity(
          context.headers,
          (t) => (identity) => createOrganizationFromCompany(t.store, needCompanies(), identity.userId, input),
        ),
      ),
      get: os.onboarding.get.handler(({ context }) =>
        inTenant("onboarding.get", context.headers, (t) => (ctx) => getOnboarding(t.store, ctx)),
      ),
      activate: os.onboarding.activate.handler(async ({ context, input }) =>
        (
          await inTenant(
            "onboarding.activate",
            context.headers,
            (t) => (ctx) =>
              // Pôr no organograma é da organização: quem não gere times ativa os agentes, e eles ficam fora dele.
              authorize(t.store, { userId: ctx.userId, via: "session" }, "teams.manage", {
                organizationId: ctx.organizationId,
              }).pipe(
                Effect.as(true),
                Effect.orElseSucceed(() => false),
                Effect.flatMap((place) => activateAreas(t.store, ctx, input.areas, { locale: input.locale, place })),
              ),
          )
        ).map(toAgent),
      ),
    },
    artifacts: {
      list: os.artifacts.list.handler(async ({ context }) =>
        (await inTenant("artifacts.list", context.headers, (t) => (ctx) => listArtifacts(t.store, ctx))).map(
          toArtifact,
        ),
      ),
      get: os.artifacts.get.handler(async ({ context, input }) => {
        const r = await inTenant("artifacts.get", context.headers, (t) => (ctx) => getArtifact(t.store, ctx, input.id));
        return {
          artifact: toArtifact(r.artifact),
          versions: r.versions.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() })),
          comments: r.comments.map(toArtifactComment),
        };
      }),
      comment: os.artifacts.comment.handler(async ({ context, input }) => {
        const r = await inTenant(
          "artifacts.comment",
          context.headers,
          (t) => (ctx) => commentArtifact(t.store, ctx, input),
        );
        return { comment: toArtifactComment(r.comment), run: toRun(r.run) };
      }),
      export: os.artifacts.export.handler(async ({ context, input }) => {
        const r = await inTenant(
          "artifacts.export",
          context.headers,
          (t) => (ctx) =>
            deps.exporter === undefined
              ? Effect.fail(new Unavailable({ cause: "sem exportador" }))
              : exportArtifact(t.store, ctx, deps.exporter, {
                  id: input.id,
                  version: input.version ?? null,
                  format: input.format,
                }),
        );
        return { fileName: r.fileName, mime: r.mime, base64: Buffer.from(r.bytes).toString("base64") };
      }),
    },
    skills: {
      list: os.skills.list.handler(async ({ context }) =>
        (await inTenant("skills.list", context.headers, (t) => (ctx) => listSkills(t.store, ctx))).map(toSkill),
      ),
      search: os.skills.search.handler(async ({ context, input }) => {
        const r = await inTenant(
          "skills.search",
          context.headers,
          (t) => (ctx) => searchAll(t.store, ctx, input.query),
        );
        const strip = <T extends { score: number }>({ score: _s, ...x }: T) => x;
        return { company: r.company.map(strip), gallery: r.gallery.map(strip), market: r.market.map(strip) };
      }),
      importLink: os.skills.importLink.handler(async ({ context, input }) =>
        toSkill(
          await inTenant(
            "skills.importLink",
            context.headers,
            (t) => (ctx) => withCatalog((c) => importSkillLink(t.store, ctx, c, input.url)),
          ),
        ),
      ),
      importFile: os.skills.importFile.handler(async ({ context, input }) =>
        toSkill(
          await inTenant("skills.importFile", context.headers, (t) => (ctx) => importSkillFile(t.store, ctx, input)),
        ),
      ),
      setAgent: os.skills.setAgent.handler(async ({ context, input }) => {
        await inTenant("skills.setAgent", context.headers, (t) => (ctx) => setAgentSkill(t.store, ctx, input));
        return { skillId: input.skillId };
      }),
      remove: os.skills.remove.handler(async ({ context, input }) => {
        await inTenant("skills.remove", context.headers, (t) => (ctx) => removeSkill(t.store, ctx, input.id));
        return { id: input.id };
      }),
      scout: os.skills.scout.handler(async ({ context, input }) =>
        (
          await inTenant(
            "skills.scout",
            context.headers,
            (t) => (ctx) => withCatalog((c) => askScout(t.store, ctx, c, input.query)),
          )
        ).map(toSkill),
      ),
    },
    insights: {
      panel: os.insights.panel.handler(async ({ context, input }) =>
        inTenant("insights.panel", context.headers, (t) => (ctx) => insights(t.store, ctx, input.days)),
      ),
      setBaseline: os.insights.setBaseline.handler(async ({ context, input }) => {
        await inTenant("insights.setBaseline", context.headers, (t) => (ctx) => setRoiBaseline(t.store, ctx, input));
        return { area: input.area };
      }),
    },
    agenda: {
      get: os.agenda.get.handler(async ({ context }) => {
        const a = await inTenant("agenda.get", context.headers, (t) => (ctx) => agenda(t.store, ctx));
        return { routines: a.routines.map(toRoutine), runs: a.runs.map(toRun) };
      }),
      create: os.agenda.create.handler(async ({ context, input }) =>
        toRoutine(
          await inTenant(
            "agenda.create",
            context.headers,
            (t) => (ctx) =>
              createRoutine(t.store, ctx, {
                agentId: input.agentId,
                task: input.task,
                kind: input.kind,
                atTime: input.atTime ?? null,
                weekday: input.weekday ?? null,
                everyHours: input.everyHours ?? null,
                timezone: input.timezone,
                doneWhen: input.doneWhen ?? null,
              }),
          ),
        ),
      ),
      change: os.agenda.change.handler(async ({ context, input }) => {
        await inTenant("agenda.change", context.headers, (t) => (ctx) => changeRoutine(t.store, ctx, input));
        return { id: input.id };
      }),
      runNow: os.agenda.runNow.handler(async ({ context, input }) =>
        toRun(await inTenant("agenda.runNow", context.headers, (t) => (ctx) => runRoutineNow(t.store, ctx, input.id))),
      ),
    },
    conduct: {
      get: os.conduct.get.handler(async ({ context, input }) =>
        toConduct(
          await inTenant("conduct.get", context.headers, (t) => (ctx) => getConduct(t.store, ctx, input.locale)),
        ),
      ),
      rules: os.conduct.rules.handler(async ({ context }) => ({
        rules: await inTenant("conduct.rules", context.headers, (t) => (ctx) => conductInForce(t.store, ctx)),
      })),
      compile: os.conduct.compile.handler(async ({ context, input }) => {
        const { rule, by } = await inConduct(
          "conduct.compile",
          context.headers,
          (t) => (ctx) => compileRule(simulation(t), ctx, input),
        );
        return { rule: toConductRule(rule), by };
      }),
      save: os.conduct.save.handler(async ({ context, input }) =>
        toConduct(
          await inConduct(
            "conduct.save",
            context.headers,
            (t) => (ctx) => Effect.andThen(saveConduct(t.store, ctx, input), getConduct(t.store, ctx, input.locale)),
          ),
        ),
      ),
      try: os.conduct.try.handler(async ({ context, input }) =>
        toConductTrial(
          await inConduct("conduct.try", context.headers, (t) => (ctx) => tryConduct(simulation(t), ctx, input)),
        ),
      ),
      publish: os.conduct.publish.handler(async ({ context, input }) =>
        toConduct(
          await inConduct(
            "conduct.publish",
            context.headers,
            (t) => (ctx) => Effect.andThen(publishConduct(t.store, ctx, input), getConduct(t.store, ctx, input.locale)),
          ),
        ),
      ),
    },
    workflows: {
      list: os.workflows.list.handler(async ({ context }) =>
        (await inTenant("workflows.list", context.headers, (t) => (ctx) => listWorkflows(t.store, ctx))).map(
          ({ workflow, lastRun }) => ({
            ...toWorkflow(workflow),
            lastRun:
              lastRun === null
                ? null
                : { id: lastRun.id, status: lastRun.status, createdAt: lastRun.createdAt.toISOString() },
          }),
        ),
      ),
      get: os.workflows.get.handler(async ({ context, input }) =>
        toWorkflowDetail(
          await inTenant("workflows.get", context.headers, (t) => (ctx) => getWorkflow(t.store, ctx, input.id)),
        ),
      ),
      create: os.workflows.create.handler(async ({ context, input }) => {
        const made = await inTenant(
          "workflows.create",
          context.headers,
          (t) => (ctx) => createWorkflow(simulation(t), ctx, input),
        );
        return { id: made.workflow.id, by: made.by };
      }),
      save: os.workflows.save.handler(async ({ context, input }) =>
        toWorkflowDetail(
          await inTenant("workflows.save", context.headers, (t) => (ctx) => saveWorkflow(t.store, ctx, input)),
        ),
      ),
      revert: os.workflows.revert.handler(async ({ context, input }) =>
        toWorkflowDetail(
          await inTenant("workflows.revert", context.headers, (t) => (ctx) => revertWorkflow(t.store, ctx, input)),
        ),
      ),
      simulate: os.workflows.simulate.handler(async ({ context, input }) => {
        const r = await inTenant(
          "workflows.simulate",
          context.headers,
          (t) => (ctx) => simulateWorkflow(simulation(t), ctx, input),
        );
        if (r.state !== "step") return r;
        const { costMicros, actions, barred, ...step } = r.step;
        return {
          state: r.state,
          step: {
            ...step,
            actions: actions.map((a) => ({ ...a, arguments: { ...a.arguments }, conduct: toFinding(a.conduct) })),
            barred: barred.map((b) => ({ text: b.text, conduct: findingOf(b.conduct) })),
            costUsd: costMicros / 1_000_000,
          },
        };
      }),
      change: os.workflows.change.handler(({ context, input }) =>
        inTenant("workflows.change", context.headers, (t) => (ctx) => changeWorkflow(t.store, ctx, input)),
      ),
      createAddress: os.workflows.createAddress.handler(({ context, input }) =>
        inTenant(
          "workflows.createAddress",
          context.headers,
          (t) => (ctx) => createWorkflowAddress(t.store, ctx, input.id),
        ),
      ),
      start: os.workflows.start.handler(({ context, input }) =>
        inTenant("workflows.start", context.headers, (t) => (ctx) => startWorkflow(t.store, ctx, input)),
      ),
      cancelRun: os.workflows.cancelRun.handler(({ context, input }) =>
        inTenant("workflows.cancelRun", context.headers, (t) => (ctx) => cancelWorkflowRun(t.store, ctx, input.runId)),
      ),
    },
    files: {
      list: os.files.list.handler(async ({ context, input }) => {
        const r = await inTenant(
          "files.list",
          context.headers,
          (t) => (ctx) => listFiles(t.store, ctx, { agentId: input.agentId ?? null, query: input.query ?? null }),
        );
        return { files: r.files.map(toFile), storage: r.storage };
      }),
      get: os.files.get.handler(async ({ context, input }) => {
        const f = await inTenant("files.get", context.headers, (t) => (ctx) => getFile(t.store, ctx, input.id));
        return { ...toFile(f), content: f.content };
      }),
      remove: os.files.remove.handler(async ({ context, input }) => {
        await inTenant("files.remove", context.headers, (t) => (ctx) => deleteFile(t.store, ctx, input.id));
        return { id: input.id };
      }),
    },
    map: {
      get: os.map.get.handler(async ({ context }) => {
        const m = await inTenant("map.get", context.headers, (t) => (ctx) => getMap(t.store, ctx));
        const iso = <T extends { createdAt: Date }>(x: T) => ({ ...x, createdAt: x.createdAt.toISOString() });
        return {
          entities: m.entities.map(iso),
          facts: m.facts.map(iso),
          links: m.links.map(iso),
          agents: m.agents,
          work: m.work.map((w) => ({ ...w })),
        };
      }),
      addEntity: os.map.addEntity.handler(async ({ context, input }) => {
        const e = await inTenant(
          "map.addEntity",
          context.headers,
          (t) => (ctx) => addEntity(t.store, ctx, { kind: input.kind, name: input.name, fact: input.fact ?? null }),
        );
        return { ...e, createdAt: e.createdAt.toISOString() };
      }),
      addLink: os.map.addLink.handler(async ({ context, input }) => {
        const l = await inTenant("map.addLink", context.headers, (t) => (ctx) => addLink(t.store, ctx, input));
        return { ...l, status: "accepted" as const, createdAt: l.createdAt.toISOString() };
      }),
      decide: os.map.decide.handler(async ({ context, input }) => {
        await inTenant("map.decide", context.headers, (t) => (ctx) => decideProposal(t.store, ctx, input));
        return { id: input.id };
      }),
    },
    brain: {
      get: os.brain.get.handler(async ({ context }) => {
        const b = await inTenant("brain.get", context.headers, (t) => (ctx) => getBrain(t.store, ctx));
        return {
          sources: b.sources.map((s) => ({
            ...s,
            createdAt: s.createdAt.toISOString(),
            readings: s.readings.map((r) => ({ ...r })),
          })),
          pages: b.pages.map((p) => ({ ...p, updatedAt: p.updatedAt.toISOString() })),
          health: b.health.map((h) => (h.kind === "conflict" ? { ...h, values: [...h.values] } : h)),
          curator: b.curator,
        };
      }),
      page: os.brain.page.handler(async ({ context, input }) => {
        const p = await inTenant("brain.page", context.headers, (t) => (ctx) => getBrainPage(t.store, ctx, input.id));
        const iso = <T extends { createdAt: Date }>(x: T) => ({ ...x, createdAt: x.createdAt.toISOString() });
        return { ...p, facts: p.facts.map(iso), links: p.links.map(iso), signals: p.signals.map(toSignal) };
      }),
      ask: os.brain.ask.handler(async ({ context, input }) => {
        const r = await inTenant("brain.ask", context.headers, (t) => (ctx) => askBrain(t.store, ctx, input.question));
        return {
          ...r,
          pages: r.pages.map((p) => ({
            ...p,
            facts: p.facts.map((f) => ({ text: f.text, sources: f.sources.map((s) => ({ ...s })) })),
            links: p.links.map((l) => ({ ...l })),
          })),
          passages: r.passages.map((p) => ({ ...p })),
          missing: [...r.missing],
        };
      }),
      addText: os.brain.addText.handler(({ context, input }) =>
        inTenant(
          "brain.addText",
          context.headers,
          (t) => (ctx) => addBrainSource(t.store, ctx, { kind: "text", ...input }),
        ),
      ),
      addFile: os.brain.addFile.handler(async ({ context, input }) => {
        const reader = deps.reader;
        const file = { name: input.file.name, bytes: new Uint8Array(await input.file.arrayBuffer()) };
        return inTenant(
          "brain.addFile",
          context.headers,
          (t) => (ctx) =>
            reader === undefined
              ? Effect.fail(new Unavailable({ cause: "sem leitor de arquivos" }))
              : addBrainFile({ store: t.store, reader }, ctx, file),
        );
      }),
      addPage: os.brain.addPage.handler(async ({ context, input }) => {
        const web = needWeb();
        // Raspar tem permissão própria: quem envia precisa das duas, e nada é cobrado antes de conferir.
        await inTenant("web.scrape", context.headers, () => () => Effect.void);
        return inTenant(
          "brain.addPage",
          context.headers,
          (t) => (ctx) => addBrainPage({ store: t.store, ...web }, ctx, input.url),
        );
      }),
      reread: os.brain.reread.handler(({ context, input }) =>
        inTenant("brain.reread", context.headers, (t) => (ctx) => rereadBrainSource(t.store, ctx, input.id)),
      ),
      remove: os.brain.remove.handler(({ context, input }) =>
        inTenant("brain.remove", context.headers, (t) => (ctx) => removeBrainSource(t.store, ctx, input.id)),
      ),
      signals: os.brain.signals.handler(async ({ context }) => {
        const r = await inTenant("brain.signals", context.headers, (t) => (ctx) => getSignals(t.store, ctx));
        return {
          ...r,
          signals: r.signals.map(toSignal),
          nightly: r.nightly === null ? null : { ...r.nightly, nextRunAt: r.nightly.nextRunAt.toISOString() },
        };
      }),
      flag: os.brain.flag.handler(({ context, input }) =>
        inTenant("brain.flag", context.headers, (t) => (ctx) => flagSignal(t.store, ctx, input)),
      ),
      curate: os.brain.curate.handler(({ context, input }) =>
        inTenant("brain.curate", context.headers, (t) => (ctx) => curateSignals(t.store, ctx, input.id ?? null)),
      ),
      decide: os.brain.decide.handler(({ context, input }) =>
        inTenant("brain.decide", context.headers, (t) => (ctx) => decideSignal(t.store, ctx, input)),
      ),
      undo: os.brain.undo.handler(({ context, input }) =>
        inTenant("brain.undo", context.headers, (t) => (ctx) => undoSignal(t.store, ctx, input.id)),
      ),
      nightly: os.brain.nightly.handler(async ({ context, input }) => {
        const r = await inTenant("brain.nightly", context.headers, (t) => (ctx) => setNightly(t.store, ctx, input));
        return { nextRunAt: r.nextRunAt?.toISOString() ?? null };
      }),
    },
    settings: {
      agentDefaults: os.settings.agentDefaults.handler(async ({ context }) => {
        const r = await inTenant(
          "settings.agentDefaults",
          context.headers,
          (t) => (ctx) => getAgentDefaults(t.store, ctx),
        );
        return {
          defaults: toDefaults(r.defaults),
          agents: r.agents.map((a) => ({
            id: a.id,
            name: a.name,
            area: a.area,
            runBudgetUsd: a.runBudgetMicros === null ? null : a.runBudgetMicros / 1_000_000,
          })),
        };
      }),
      setAgentDefaults: os.settings.setAgentDefaults.handler(async ({ context, input }) =>
        toDefaults(
          await inTenant(
            "settings.setAgentDefaults",
            context.headers,
            (t) => (ctx) => setAgentDefaults(t.store, ctx, input),
          ),
        ),
      ),
      setAgentBudget: os.settings.setAgentBudget.handler(async ({ context, input }) => {
        await inTenant("settings.setAgentBudget", context.headers, (t) => (ctx) => setAgentBudget(t.store, ctx, input));
        return { agentId: input.agentId };
      }),
    },
    memory: {
      list: os.memory.list.handler(async ({ context, input }) =>
        (
          await inTenant(
            "memory.list",
            context.headers,
            (t) => (ctx) => listMemories(t.store, ctx, { agentId: input.agentId ?? null, query: input.query ?? null }),
          )
        ).map(toMemory),
      ),
      add: os.memory.add.handler(async ({ context, input }) =>
        toMemory(await inTenant("memory.add", context.headers, (t) => (ctx) => addMemory(t.store, ctx, input))),
      ),
      correct: os.memory.correct.handler(async ({ context, input }) =>
        toMemory(await inTenant("memory.correct", context.headers, (t) => (ctx) => correctMemory(t.store, ctx, input))),
      ),
      pin: os.memory.pin.handler(async ({ context, input }) =>
        toMemory(await inTenant("memory.pin", context.headers, (t) => (ctx) => pinMemory(t.store, ctx, input))),
      ),
      remove: os.memory.remove.handler(async ({ context, input }) => {
        await inTenant("memory.remove", context.headers, (t) => (ctx) => deleteMemory(t.store, ctx, input.id));
        return { id: input.id };
      }),
      forget: os.memory.forget.handler(async ({ context, input }) => ({
        count: await inTenant(
          "memory.forget",
          context.headers,
          (t) => (ctx) => forgetEverywhere(t.store, ctx, input.term),
        ),
      })),
    },
    tables: {
      list: os.tables.list.handler(async ({ context }) =>
        (await inTenant("tables.list", context.headers, (t) => (ctx) => listTables(t.store, ctx))).map((x) =>
          toTable(x.table, x.access),
        ),
      ),
      create: os.tables.create.handler(async ({ context, input }) =>
        toTable(
          await inTenant("tables.create", context.headers, (t) => (ctx) => createTable(t.store, ctx, input)),
          "owner",
        ),
      ),
      get: os.tables.get.handler(async ({ context, input }) => {
        const r = await inTenant("tables.get", context.headers, (t) => (ctx) => getTable(t.store, ctx, input.id));
        return {
          table: toTable(r.table, r.access),
          rows: r.rows.map(toTableRow),
          history: r.history.map((h) => ({ ...h, at: h.at.toISOString() })),
        };
      }),
      addColumn: os.tables.addColumn.handler(async ({ context, input }) => {
        await inTenant(
          "tables.addColumn",
          context.headers,
          (t) => (ctx) => addColumn(t.store, ctx, input.id, input.column),
        );
        return { id: input.id };
      }),
      setAccess: os.tables.setAccess.handler(async ({ context, input }) => {
        await inTenant("tables.setAccess", context.headers, (t) => (ctx) => setTableAccess(t.store, ctx, input));
        return { id: input.id };
      }),
      insertRow: os.tables.insertRow.handler(async ({ context, input }) => {
        const row = await inTenant(
          "tables.insertRow",
          context.headers,
          (t) => (ctx) => changeRow(t.store, ctx, input.id, { kind: "insert", values: input.values }),
        );
        if (row === null) throw new Error("inserção sem linha");
        return toTableRow(row);
      }),
      updateRow: os.tables.updateRow.handler(async ({ context, input }) => {
        const row = await inTenant(
          "tables.updateRow",
          context.headers,
          (t) => (ctx) =>
            changeRow(t.store, ctx, input.id, { kind: "update", rowId: input.rowId, values: input.values }),
        );
        if (row === null) throw new Error("edição sem linha");
        return toTableRow(row);
      }),
      deleteRow: os.tables.deleteRow.handler(async ({ context, input }) => {
        await inTenant(
          "tables.deleteRow",
          context.headers,
          (t) => (ctx) => changeRow(t.store, ctx, input.id, { kind: "delete", rowId: input.rowId }),
        );
        return { rowId: input.rowId };
      }),
    },
    live: {
      team: os.live.team.handler(async ({ context }) =>
        toLive(await inTenant("live.team", context.headers, (t) => (ctx) => liveTeam(t.store, ctx, { redact: false }))),
      ),
      tv: os.live.tv.handler(async ({ context }) =>
        toLive(await inTenant("live.tv", context.headers, (t) => (ctx) => liveTeam(t.store, ctx, { redact: true }))),
      ),
    },
    views: {
      doneForMe: os.views.doneForMe.handler(async ({ context }) => {
        const r = await inTenant("views.doneForMe", context.headers, (t) => (ctx) => doneForMe(t.store, ctx));
        return {
          items: r.items.map((i) => ({
            run: toRun(i.run),
            agentName: i.agentName,
            hasReceipt: i.hasReceipt,
            group: groupOf(i),
          })),
          totals: r.totals,
        };
      }),
      myAgents: os.views.myAgents.handler(async ({ context }) =>
        (await inTenant("views.myAgents", context.headers, (t) => (ctx) => myAgents(t.store, ctx))).map((s) => ({
          agentId: s.agentId,
          memberId: s.memberId,
          name: s.name,
          total: s.total,
          delivered: s.delivered,
          failed: s.failed,
          escalated: s.escalated,
          active: s.active,
          waiting: s.waiting,
          spentMicros: s.spentMicros,
          lastStatus: s.lastStatus,
          lastRunAt: s.lastRunAt?.toISOString() ?? null,
        })),
      ),
      activity: os.views.activity.handler(async ({ context }) =>
        (await inTenant("views.activity", context.headers, (t) => (ctx) => memberActivity(t.store, ctx))).map((a) => ({
          ...a,
        })),
      ),
    },
    attention: {
      list: os.attention.list.handler(async ({ context }) =>
        (
          await inTenant(
            "attention.list",
            context.headers,
            (t) => (ctx) =>
              Effect.flatMap(personPermissions(t, ctx), (mine) =>
                attention(t.store, ctx, mine.includes("agents.manage")),
              ),
          )
        ).map(toAttention),
      ),
      seen: os.attention.seen.handler(async ({ context, input }) => {
        await inTenant("attention.seen", context.headers, (t) => (ctx) => markSeen(t.store, ctx, input.runId));
        return { runId: input.runId };
      }),
    },
    gallery: {
      list: os.gallery.list.handler(async ({ context, input }) =>
        (await inTenant("gallery.list", context.headers, (t) => (ctx) => listGallery(t.store, ctx, input))).map(
          toGalleryItem,
        ),
      ),
      item: os.gallery.item.handler(async ({ context, input }) => {
        const item = await inTenant(
          "gallery.item",
          context.headers,
          (t) => (ctx) => getGalleryItem(t.store, ctx, input.slug),
        );
        return { ...toGalleryItem(item), versions: item.versions.map(toGalleryVersion) };
      }),
      install: os.gallery.install.handler(async ({ context, input }) => {
        const r = await inTenant(
          "gallery.install",
          context.headers,
          (t) => (ctx) => installGalleryVersion(t.store, ctx, input),
        );
        return { agent: toAgent(r.agent), receipt: toReceipt(r.receipt) };
      }),
      installations: os.gallery.installations.handler(async ({ context }) =>
        (
          await inTenant(
            "gallery.installations",
            context.headers,
            (t) => (ctx) => listGalleryInstallations(t.store, ctx),
          )
        ).map(toReceipt),
      ),
    },
    mcp: {
      catalog: os.mcp.catalog.handler(({ context }) =>
        inTenant(
          "mcp.catalog",
          context.headers,
          () => () =>
            Effect.succeed((deps.apps ?? []).map((a) => ({ id: a.id, name: a.name, url: a.url, works: [...a.works] }))),
        ),
      ),
      list: os.mcp.list.handler(async ({ context }) => {
        const view = await inTenant("mcp.list", context.headers, (t) => (ctx) => listMcp(t.store, ctx));
        return { connections: view.connections.map(toMcpConnection), tools: view.tools.map(toMcpTool) };
      }),
      connect: os.mcp.connect.handler(async ({ context, input }) => {
        const r = await inTenant(
          "mcp.connect",
          context.headers,
          (t) => (ctx) => withMcp(t, (m) => connectMcp(m, ctx, input)),
        );
        return { connection: toMcpConnection(r.connection), authorizationUrl: r.authorizationUrl };
      }),
      connectPersonal: os.mcp.connectPersonal.handler(async ({ context, input }) => {
        const r = await inTenant(
          "mcp.connectPersonal",
          context.headers,
          (t) => (ctx) => withMcp(t, (m) => connectPersonalMcp(m, ctx, input)),
        );
        return { connection: toMcpConnection(r.connection), authorizationUrl: r.authorizationUrl };
      }),
      checkAll: os.mcp.checkAll.handler(async ({ context }) =>
        (await inTenant("mcp.checkAll", context.headers, (t) => (ctx) => withMcp(t, (m) => checkAllMcp(m, ctx)))).map(
          toMcpConnection,
        ),
      ),
      finishAuthorization: os.mcp.finishAuthorization.handler(async ({ context, input }) =>
        toMcpConnection(
          await inTenant(
            "mcp.finishAuthorization",
            context.headers,
            (t) => (ctx) => withMcp(t, (m) => finishMcpAuthorization(m, ctx, input)),
          ),
        ),
      ),
      refresh: os.mcp.refresh.handler(async ({ context, input }) => {
        const r = await inTenant(
          "mcp.refresh",
          context.headers,
          (t) => (ctx) => withMcp(t, (m) => refreshMcp(m, ctx, input.id)),
        );
        return { connection: toMcpConnection(r.connection), authorizationUrl: r.authorizationUrl };
      }),
      acceptTool: os.mcp.acceptTool.handler(({ context, input }) =>
        inTenant("mcp.acceptTool", context.headers, (t) => (ctx) => acceptMcpTool(t.store, ctx, input.id)),
      ),
    },
    inbox: {
      list: os.inbox.list.handler(async ({ context }) =>
        (await inTenant("inbox.list", context.headers, (t) => (ctx) => listInbox(t.store, ctx))).map((item) => ({
          conversation: toConversation(item.conversation),
          lastRun: item.lastRun === null ? null : toRun(item.lastRun),
          waiting: item.waiting,
          lastActivityAt: item.lastActivityAt.toISOString(),
        })),
      ),
      take: os.inbox.take.handler(({ context, input }) =>
        inTenant("inbox.take", context.headers, (t) => (ctx) => takeConversation(t.store, ctx, input.id)),
      ),
      reply: os.inbox.reply.handler(({ context, input }) =>
        inTenant("inbox.reply", context.headers, (t) => (ctx) => replyAsPerson(t.store, ctx, input)),
      ),
      release: os.inbox.release.handler(({ context, input }) =>
        inTenant("inbox.release", context.headers, (t) => (ctx) => releaseConversation(t.store, ctx, input.id)),
      ),
    },
    approvals: {
      list: os.approvals.list.handler(async ({ context }) =>
        (await inTenant("approvals.list", context.headers, (t) => (ctx) => listApprovals(t.store, ctx))).map(
          toApproval,
        ),
      ),
      decide: os.approvals.decide.handler(({ context, input }) =>
        inTenant("approvals.decide", context.headers, (t) => (ctx) => decideApproval(t.store, ctx, input)),
      ),
    },
    members: {
      list: os.members.list.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => listMembers(t.store, i, input.organizationId)),
      ),
      offboard: os.members.offboard.handler(({ context, input }) =>
        asIdentity(context.headers, (t) => (i) => offboardMember(t.store, i, input.organizationId, input.userId)),
      ),
    },
    clients: {
      pending: os.clients.pending.handler(async ({ context, input }) => {
        const grant = await asIdentity(context.headers, (t) => () => pendingGrant(t.store, input));
        return {
          name: grant.clientName,
          kind: grant.kind,
          returnsTo: grant.redirectUri === null ? null : returnAddress(grant.redirectUri),
          expiresAt: grant.expiresAt.toISOString(),
        };
      }),
      approve: os.clients.approve.handler(async ({ context, input }) => {
        const { issuer } = needMcpServer();
        const { access, allowCleanup, locale } = input;
        // Dar o nível de administrar exige ter esse nível: a mesma permissão de decidir pedidos.
        const route = access === "manage" ? "clients.decide" : "clients.approve";
        const settings = { access, allowCleanup, locale, toolsets: [...new Set(input.toolsets)] };
        const { redirectTo } = await inTenant(
          route,
          context.headers,
          (t) => (ctx) => approveClient(t.store, ctx, input, settings, issuer),
        );
        return { redirectTo };
      }),
      deny: os.clients.deny.handler(({ context, input }) => {
        const { issuer } = needMcpServer();
        return asIdentity(context.headers, (t) => () => denyClient(t.store, input, issuer));
      }),
      list: os.clients.list.handler(async ({ context }) => ({
        url: needMcpServer().url,
        connections: (await inTenant("clients.list", context.headers, (t) => (ctx) => listClients(t.store, ctx))).map(
          toClient,
        ),
      })),
      revoke: os.clients.revoke.handler(({ context, input }) =>
        inTenant(
          "clients.revoke",
          context.headers,
          (t) => (ctx) =>
            Effect.flatMap(personPermissions(t, ctx), (mine) =>
              revokeClient(t.store, ctx, input.id, mine.includes("agents.manage")),
            ),
        ),
      ),
      requests: os.clients.requests.handler(async ({ context }) => {
        const { requests, connections, keys } = await inTenant(
          "clients.requests",
          context.headers,
          (t) => (ctx) =>
            Effect.all({
              requests: listActionRequests(t.store, ctx),
              connections: listClients(t.store, ctx),
              keys: listApiKeys(t.store, ctx),
            }),
        );
        const names = new Map([...connections, ...keys].map((c) => [c.id, c.name]));
        return requests.map((r) => ({
          id: r.id,
          client: names.get(r.connectionId ?? r.apiKeyId ?? "") ?? "",
          tool: r.tool,
          details: { ...r.details },
          status: requestStatus(r),
          createdAt: r.createdAt.toISOString(),
          decidedAt: r.decidedAt?.toISOString() ?? null,
        }));
      }),
      decide: os.clients.decide.handler(async ({ context, input }) => {
        const server = needMcpServer();
        const { ctx, request } = await inTenant(
          "clients.decide",
          context.headers,
          (t) => (ctx) =>
            Effect.gen(function* () {
              const request = yield* getActionRequest(t.store, ctx, input.id);
              const needs = server.permissionOf(request.tool);
              // Ninguém aprova por um cliente o que não poderia fazer na tela.
              if (needs !== null && !(yield* personPermissions(t, ctx)).includes(needs))
                return yield* Effect.fail(new Forbidden());
              return { ctx, request: yield* decideActionRequest(t.store, ctx, input.id, input.decision) };
            }),
        );
        if (input.decision === "refused") return { id: input.id, status: "refused" as const };
        const result = await server.runApproved(ctx, request);
        await runOrThrow(finishActionRequest(needTenancy().store, ctx, input.id, result), log);
        return { id: input.id, status: result.ok ? ("done" as const) : ("failed" as const) };
      }),
    },
    emergency: {
      status: os.emergency.status.handler(({ context }) =>
        inTenant("emergency.status", context.headers, (t) => (ctx) => emergencyStatus(t.store, ctx)),
      ),
      stop: os.emergency.stop.handler(({ context, input }) =>
        inTenant("emergency.stop", context.headers, (t) => (ctx) => stopAgents(t.store, ctx, input.agentId ?? null)),
      ),
      resume: os.emergency.resume.handler(({ context, input }) =>
        inTenant(
          "emergency.resume",
          context.headers,
          (t) => (ctx) => resumeAgents(t.store, ctx, input.agentId ?? null),
        ),
      ),
    },
    dev: {
      payCheckout: os.dev.payCheckout.handler(({ input }) => {
        const simulated = deps.config.environment === "production" ? undefined : deps.billing?.simulated;
        if (simulated === undefined) throw new ORPCError("NOT_FOUND");
        return { ok: input.outcome === "pay" ? simulated.pay(input.sessionId) : simulated.abandon(input.sessionId) };
      }),
      emails: os.dev.emails.handler(({ input }) => {
        if (deps.config.environment === "production" || deps.devOutbox === undefined) throw new ORPCError("NOT_FOUND");
        return deps.devOutbox.list(input.to).map((e) => ({ ...e, sentAt: e.sentAt.toISOString() }));
      }),
      addMember: os.dev.addMember.handler(async ({ input }) => {
        const add = deps.config.environment === "production" ? null : deps.tenancy?.devAddMember;
        if (add === null || add === undefined) throw new ORPCError("NOT_FOUND");
        return add(input);
      }),
      identities: os.dev.identities.handler(async () => {
        const lister = deps.config.environment === "production" ? null : deps.tenancy?.devIdentities;
        if (lister === null || lister === undefined) throw new ORPCError("NOT_FOUND");
        try {
          return await lister();
        } catch (cause) {
          log?.({ level: "error", msg: "identidades de desenvolvimento indisponíveis", cause: String(cause) });
          throw new ORPCError("SERVICE_UNAVAILABLE");
        }
      }),
    },
  });
  const inProcess = createRouterClient(router, {
    context: (options: { headers: Headers }) => options,
  }) as unknown as Record<
    string,
    Record<string, (input: unknown, options: { context: { headers: Headers } }) => Promise<unknown>>
  >;
  const mcpServer =
    deps.mcpServer === undefined || deps.tenancy === undefined
      ? undefined
      : createMcpServer(
          { ...deps.mcpServer, tenancy: deps.tenancy, version: deps.config.version, ...(log ? { log } : {}) },
          (path, headers, input) => {
            const [area, name] = path.split(".") as [string, string];
            const procedure = inProcess[area]?.[name];
            if (procedure === undefined) throw new ORPCError("NOT_FOUND");
            return procedure(input, { context: { headers } });
          },
        );
  const rpc = new RPCHandler(router);
  const app = new Hono();

  app.use(async (c, next) => {
    const start = performance.now();
    await next();
    log?.({
      level: "info",
      msg: "request",
      method: c.req.method,
      // O endereço de um workflow é um segredo: nunca vai para o registro.
      path: c.req.path.replace(/^(\/api\/hooks\/).+/, "$1***"),
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    });
  });

  app.get("/health", (c) => c.json({ ok: true }));

  // API pública REST (spec 007): chave de API, idempotência, versão por data e OpenAPI.
  const publicApi = createPublicApi({
    tenancy: deps.tenancy,
    ...(log ? { log } : {}),
    ...(deps.tasks ? { tasks: deps.tasks } : {}),
  });
  app.all("/v1/*", (c) => publicApi.handle(c.req.raw));

  // Servidor MCP (spec 116): o protocolo em `/mcp` e a autorização que ele descobre pelos metadados.
  for (const path of ["/mcp", "/mcp/info", "/oauth/*", "/.well-known/*"])
    app.all(path, async (c) => (await mcpServer?.handle(c.req.raw)) ?? c.json({ error: "not_found" }, 404));

  // Avisos do provedor de pagamento (spec 005): corpo cru para conferir a assinatura; 400 se não confere.
  app.post("/api/billing/webhook/:provider", async (c) => {
    const billing = deps.billing;
    const t = deps.tenancy;
    if (billing === undefined || t === undefined || c.req.param("provider") !== billing.provider.id) {
      return c.json({ code: "NOT_FOUND" }, 404);
    }
    const raw = await c.req.text();
    const result = await Effect.runPromise(
      Effect.result(handleProviderEvent(t.store, billing.provider, raw, c.req.header("stripe-signature") ?? null)),
    );
    if (result._tag === "Failure") {
      log?.({ level: "error", msg: "aviso de pagamento não aplicado", error: result.failure._tag });
      return c.json({ code: "SERVICE_UNAVAILABLE" }, 503);
    }
    if (result.success === "invalid") return c.json({ code: "INVALID_SIGNATURE" }, 400);
    return c.json({ received: true, outcome: result.success });
  });

  // Outro sistema começa um workflow (spec 139): o segredo do endereço é a prova, e o corpo é só dado.
  app.post(
    "/api/hooks/:secret",
    bodyLimit({ maxSize: 64_000, onError: (c) => c.json({ code: "PAYLOAD_TOO_LARGE" }, 413) }),
    async (c) => {
      const t = deps.tenancy;
      if (t === undefined) return c.json({ code: "SERVICE_UNAVAILABLE" }, 503);
      const result = await Effect.runPromise(
        Effect.result(
          receiveWorkflowEvent(t.store.workflows, {
            secret: c.req.param("secret"),
            key: c.req.header("idempotency-key") ?? c.req.header("webhook-id") ?? null,
            data: await c.req.text(),
          }),
        ),
      );
      if (result._tag === "Failure") {
        log?.({ level: "error", msg: "aviso de workflow não aplicado", error: result.failure._tag });
        return c.json({ code: "SERVICE_UNAVAILABLE" }, 503);
      }
      if (result.success === "not_found") return c.json({ code: "NOT_FOUND" }, 404);
      if (result.success === "busy") return c.json({ code: "TOO_MANY_REQUESTS" }, 429);
      return c.json({ received: true, repeated: result.success === "repeated" }, 202);
    },
  );

  app.all("/api/auth/*", async (c): Promise<Response> => {
    if (deps.auth === undefined) return Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
    return deps.auth.handler(c.req.raw);
  });

  // Backoffice (spec 008): só staff, conferido pelo banco.
  const admin = createAdminApi({
    tenancy: deps.tenancy,
    production: deps.config.environment === "production",
    ...(log ? { log } : {}),
  });
  app.use("/admin/rpc/*", async (c, next) => {
    const { matched, response } = await admin.handle(c.req.raw, {
      prefix: "/admin/rpc",
      context: { headers: c.req.raw.headers },
    });
    if (matched) return c.newResponse(response.body, response);
    await next();
  });

  // O maior pedido é um arquivo de 10 MB para o Cérebro; acima disso nem se lê o corpo.
  app.use(
    "/rpc/*",
    bodyLimit({
      maxSize: FILE_LIMIT + 1_000_000,
      onError: () =>
        // No formato do oRPC, para o SDK entregar o código a quem chamou.
        Response.json(
          { json: { defined: false, code: "PAYLOAD_TOO_LARGE", status: 413, message: "Payload Too Large" } },
          { status: 413 },
        ),
    }),
  );
  app.use("/rpc/*", async (c, next) => {
    const { matched, response } = await rpc.handle(c.req.raw, {
      prefix: "/rpc",
      context: { headers: c.req.raw.headers },
    });
    if (matched) return c.newResponse(response.body, response);
    await next();
  });

  return app;
}
