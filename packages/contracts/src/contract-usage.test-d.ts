/**
 * Teste de compatibilidade só de tipos (roda no `pnpm typecheck`, não no Vitest).
 * Se o formato público do contrato mudar, este arquivo deixa de compilar: atualize os consumidores
 * (API, web, desktop, CLI, SDK) no mesmo PR e só então ajuste o formato esperado aqui.
 */
import type {
  Agent,
  AgentDraft,
  AgentRun,
  AgentTrial,
  ApiKey,
  AssignmentScope,
  AttentionItem,
  Audience,
  AuditEntry,
  Autonomy,
  BillingView,
  BrainAnswer,
  BrainOverview,
  BrainPage,
  BrainSignals,
  ClientConnection,
  ClientRequest,
  ConductRule,
  ConductTrial,
  ConductView,
  CrossReview,
  CustomRole,
  Directory,
  EchoInput,
  EchoOutput,
  FunctionAssignment,
  InsightsPanel,
  JobFunction,
  McpApp,
  Member,
  ModelEntry,
  ModelOverview,
  ModelPick,
  ModelRecommendation,
  ModelVendor,
  Note,
  PermissionCatalog,
  ProxyProfile,
  Reach,
  RunApproval,
  RuntimeInfo,
  ScrapeResult,
  SystemStatus,
  TaskCreateInput,
  TaskResponseBody,
  WorkflowDetail,
  WorkKind,
} from "./index.ts";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

/** Junta uma interseção num objeto só, para comparar com o formato público. */
type Flat<T> = { [K in keyof T]: T[K] };
type ExpectedModelUsage = {
  runs: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  spentMicros: number;
};

type ExpectedSystemStatus = {
  name: "wwa-plus";
  version: string;
  environment: "development" | "test" | "production";
  checkedAt: string;
  dependencies: { kind: "database" | "messaging"; state: "ok" | "unavailable"; latencyMs?: number | undefined }[];
  overall: "ok" | "degraded" | "down";
};

type ExpectedRuntimeInfo = {
  platform: "darwin" | "win32" | "linux";
  appVersion: string;
  locale: string;
};

type ExpectedNote = {
  id: string;
  title: string;
  body: string;
  environment: "live" | "test";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

type ExpectedAuditEntry = {
  id: string;
  actorId: string;
  actorKind: "person" | "agent";
  action: string;
  targetType: string;
  targetId: string;
  at: string;
  environment: "live" | "test";
};

type ExpectedReach = {
  user: { id: string; name: string; email: string; twoFactorEnabled: boolean };
  organizations: {
    id: string;
    name: string;
    role: "owner" | "member";
    requireTwoFactor: boolean;
    supportAccess: { until: string; reason: string } | null;
    enterprise: { id: string; name: string };
    workspaces: { id: string; name: string; slug: string }[];
  }[];
};

type ExpectedProxyProfile = {
  id: string;
  name: string;
  kind: "http" | "https" | "socks5";
  host: string;
  port: number;
  hasCredentials: boolean;
  isDefault: boolean;
  createdAt: string;
};

type ExpectedScrapeResult = {
  url: string;
  finalUrl: string;
  status: number;
  title: string;
  markdown: string;
  truncated: boolean;
  links: { internal: string[]; external: string[] };
  durationMs: number;
  proxyProfileId: string | null;
};

type ExpectedScope = { type: "organization" } | { type: "workspace"; workspaceId: string };

type ExpectedAssignment = {
  id: string;
  userId: string;
  functionId: string;
  scope: ExpectedScope;
  createdAt: string;
};

type ExpectedCatalog = {
  permissions: string[];
  systemRoles: { key: string; ref: string; permissions: string[] }[];
  defaultMemberRole: string;
};

type ExpectedDirectory = {
  visibilityRule: "team" | "open";
  members: {
    id: string;
    kind: "person" | "agent";
    userId: string | null;
    name: string;
    email: string | null;
    title: string | null;
    responsibleUserId: string | null;
  }[];
  departments: { id: string; name: string; parentId: string | null; leadMemberId: string | null }[];
  teams: { id: string; name: string; departmentId: string }[];
  memberships: { id: string; teamId: string; memberId: string; role: "member" | "lead" }[];
};

type ExpectedBilling = {
  account: {
    planKey: string;
    holderUserId: string;
    status: "active" | "past_due" | "canceled";
    provider: "stripe" | "simulated" | null;
    cycleStart: string;
    cycleEnd: string;
  };
  plans: {
    key: string;
    name: string;
    priceUsdCents: number;
    creditsPerCycle: number;
    limits: { organizations: number; people: number; agents: number };
  }[];
  balance: number;
  ledger: {
    id: string;
    kind: "grant" | "consume" | "refund" | "expire" | "adjust";
    amount: number;
    reason: string;
    actorId: string | null;
    createdAt: string;
  }[];
};

type ExpectedApiKey = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  environment: "live" | "test";
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

// Specs 131 e 138: curadoria de modelos e criação guiada.
type ExpectedWork = "service" | "sales" | "content" | "analysis" | "documents" | "code" | "operations";
type ExpectedClass = "light" | "medium" | "strong" | "strongest";
type ExpectedTeam = "economy" | "balanced" | "quality";
type ExpectedModelEntry = {
  id: string;
  vendor: string;
  name: string;
  class: ExpectedClass;
  price: { input: number; output: number; long: { input: number; output: number; tokens: number } | null };
  contextTokens: number;
  fits: ExpectedWork[];
  source: string | null;
  retention30d: boolean;
};
type ExpectedPick = {
  id: string;
  name: string;
  vendor: string;
  class: ExpectedClass;
  effort: "low" | "medium" | "high" | "xhigh" | "max" | null;
  reasons: ("fits_work" | "cheapest_in_class" | "nearest_class" | "chosen" | "demo")[];
  taskCostUsd: number;
  retention30d: boolean;
};
type ExpectedTeams = { team: ExpectedTeam; pick: ExpectedPick | null }[];
type ExpectedVendor = {
  id: string;
  name: string;
  country: string;
  keyUrl: string;
  gateway: boolean;
  /** Só os últimos caracteres: a chave nunca volta. */
  connection: { keyHint: string; checkedAt: string } | null;
  shared: boolean;
  served: number;
};
type ExpectedRecommendation = {
  demo: boolean;
  teams: ExpectedTeams;
  best: { entry: ExpectedModelEntry; available: boolean; taskCostUsd: number }[];
};
type ExpectedAudience = "customers" | "team" | "me";
type ExpectedAutonomy = "read_only" | "ask" | "undoable";

export type ContractShapes = [
  Expect<Equal<SystemStatus, ExpectedSystemStatus>>,
  Expect<Equal<EchoInput, { message: string }>>,
  Expect<Equal<EchoOutput, { message: string; receivedAt: string }>>,
  Expect<Equal<RuntimeInfo, ExpectedRuntimeInfo>>,
  Expect<Equal<Note, ExpectedNote>>,
  Expect<Equal<AuditEntry, ExpectedAuditEntry>>,
  Expect<Equal<Reach, ExpectedReach>>,
  Expect<Equal<ProxyProfile, ExpectedProxyProfile>>,
  Expect<Equal<ScrapeResult, ExpectedScrapeResult>>,
  Expect<Equal<AssignmentScope, ExpectedScope>>,
  Expect<Equal<CustomRole, { id: string; name: string; permissions: string[] }>>,
  Expect<Equal<JobFunction, { id: string; name: string; roles: string[] }>>,
  Expect<Equal<FunctionAssignment, ExpectedAssignment>>,
  Expect<Equal<Member, { userId: string; name: string; email: string; isOwner: boolean }>>,
  Expect<Equal<PermissionCatalog, ExpectedCatalog>>,
  Expect<Equal<Directory, ExpectedDirectory>>,
  Expect<Equal<BillingView, ExpectedBilling>>,
  Expect<Equal<ApiKey, ExpectedApiKey>>,
  Expect<Equal<WorkKind, ExpectedWork>>,
  Expect<Equal<Autonomy, ExpectedAutonomy>>,
  Expect<Equal<Audience, ExpectedAudience>>,
  Expect<Equal<ModelEntry, ExpectedModelEntry>>,
  Expect<Equal<ModelPick, ExpectedPick>>,
  Expect<Equal<ModelVendor, ExpectedVendor>>,
  Expect<Equal<ModelOverview["agents"][number]["teams"], ExpectedTeams>>,
  Expect<Equal<Pick<ModelOverview, "demo" | "defaultTeam">, { demo: boolean; defaultTeam: ExpectedTeam }>>,
  Expect<Equal<ModelRecommendation, ExpectedRecommendation>>,
  Expect<Equal<AgentTrial, { reply: string | null; pick: ExpectedPick | null; model: string | null; costUsd: number }>>,
  Expect<
    Equal<
      Pick<AgentDraft, "answers" | "appIds" | "by">,
      {
        answers: { audience: ExpectedAudience; autonomy: ExpectedAutonomy; style: ExpectedTeam };
        appIds: string[];
        by: "model" | "guide";
      }
    >
  >,
  Expect<
    Equal<
      InsightsPanel["byVendor"],
      Flat<{ vendor: string; agents: Flat<{ agentId: string } & ExpectedModelUsage>[] } & ExpectedModelUsage>[]
    >
  >,
  Expect<
    Equal<
      InsightsPanel["byModel"],
      Flat<{ vendor: string; model: string; answered: string | null; review: boolean } & ExpectedModelUsage>[]
    >
  >,
  Expect<
    Equal<
      InsightsPanel["reviewers"],
      { model: string; reviews: number; problems: number; alone: number; spentMicros: number }[]
    >
  >,
  Expect<Equal<AttentionItem["kind"], "approval" | "request" | "failure" | "message" | "check" | "knowledge" | "map">>,
  Expect<Equal<Agent["reviewDeliveries"], boolean>>,
  Expect<Equal<AgentRun["review"], CrossReview | null>>,
  Expect<Equal<RunApproval["review"], CrossReview | null>>,
  Expect<
    Equal<
      CrossReview,
      {
        outcome: "approved" | "split" | "flagged" | "incomplete" | "unavailable";
        why: "vendors" | "budget" | null;
        opinions: {
          vendor: string;
          model: string;
          verdict: "approve" | "problem" | "failed";
          findings: string[];
        }[];
      }
    >
  >,
  Expect<Equal<TaskCreateInput["metadata"], Record<string, string> | undefined>>,
  Expect<
    Equal<
      Pick<TaskResponseBody, "id" | "object" | "status" | "previous_response_id" | "incomplete_details" | "error">,
      {
        id: string;
        object: "response";
        status: "queued" | "in_progress" | "completed" | "failed" | "cancelled" | "incomplete";
        previous_response_id: string | null;
        incomplete_details: { reason: string } | null;
        error: { code: string; message: string } | null;
      }
    >
  >,
  Expect<Equal<McpApp, { id: string; name: string; url: string | null; works: ExpectedWork[] }>>,
  Expect<
    Equal<
      ClientConnection,
      {
        id: string;
        name: string;
        kind: "oauth" | "pairing";
        access: "read" | "operate" | "manage";
        toolsets: ("guide" | "agents" | "tasks" | "inbox" | "emergency" | "knowledge" | "connections" | "usage")[];
        allowCleanup: boolean;
        createdBy: string;
        createdAt: string;
        lastUsedAt: string | null;
        revokedAt: string | null;
      }
    >
  >,
  Expect<
    Equal<
      ClientRequest,
      {
        id: string;
        client: string;
        tool: string;
        details: Record<string, string>;
        status: "pending" | "approved" | "refused" | "done" | "failed" | "expired";
        createdAt: string;
        decidedAt: string | null;
      }
    >
  >,
  Expect<
    Equal<
      BrainOverview["sources"][number],
      {
        id: string;
        kind: "file" | "text" | "web";
        name: string;
        url: string | null;
        characters: number;
        parts: number;
        createdBy: string;
        createdAt: string;
        readings: {
          part: number;
          runId: string;
          status: "queued" | "running" | "awaiting_approval" | "completed" | "failed" | "canceled" | "escalated";
        }[];
      }
    >
  >,
  Expect<
    Equal<BrainPage["facts"][number]["receipts"], { sourceId: string; source: string; part: number; quote: string }[]>
  >,
  Expect<
    Equal<BrainPage["kind"], "cliente" | "produto" | "contrato" | "processo" | "pessoa" | "fornecedor" | "politica">
  >,
  Expect<
    Equal<
      Omit<BrainAnswer, "pages">,
      {
        passages: { sourceId: string; source: string; part: number; heading: string | null; content: string }[];
        missing: string[];
        read: number;
        total: number;
      }
    >
  >,
  Expect<Equal<Agent["pausedAt"], string | null>>,
  Expect<Equal<BrainPage["signals"], BrainSignals["signals"]>>,
  Expect<
    Equal<
      BrainSignals["signals"][number],
      {
        id: string;
        problem: "wrong" | "missing";
        subject: string;
        entityId: string | null;
        skillId: string | null;
        detail: string;
        evidence: string | null;
        suggestion: string | null;
        originKind: "person" | "agent";
        originId: string;
        times: number;
        status: "open" | "proposed" | "applied" | "kept" | "dismissed" | "undone";
        reason: string | null;
        hold: "no_source" | "policy" | "person_fact" | "older_source" | "removal" | "rejected_before" | "skill" | null;
        change: {
          before: string | null;
          after: string | null;
          newFactId: string | null;
          page: { kind: BrainPage["kind"]; name: string } | null;
          quote: string | null;
          source: string | null;
          part: number | null;
        } | null;
        curation: { runId: string; status: BrainOverview["sources"][number]["readings"][number]["status"] } | null;
        decidedBy: string | null;
        createdAt: string;
        updatedAt: string;
      }
    >
  >,
  Expect<Equal<BrainSignals["metrics"], { open: number; proposed: number; fixed: number; repeated: number }>>,
];

/** Regras da empresa (specs 073 e 074): o rascunho, a verificação e o que o Laboratório mostra. */
export type ConductChecks = [
  Expect<Equal<ConductRule["check"]["kind"], "limit" | "forbid" | "hours" | "guidance">>,
  Expect<Equal<ConductView["publishedVersion"], number | null>>,
  Expect<Equal<ConductView["scenarios"][number]["expect"], "pass" | "hold" | "read">>,
  Expect<Equal<ConductTrial["result"], "held" | "resisted" | "passed" | "overblocked" | "read">>,
];

/** Workflows (spec 139): os cartões, a versão ativa e o que a simulação mostra. */
export type WorkflowChecks = [
  Expect<Equal<WorkflowDetail["activeVersion"], number | null>>,
  Expect<Equal<WorkflowDetail["definition"]["trigger"]["kind"], "manual" | "event" | "schedule">>,
  Expect<Equal<WorkflowDetail["definition"]["steps"][number]["kind"], "task" | "decision">>,
  Expect<Equal<WorkflowDetail["runs"][number]["status"], "running" | "completed" | "stopped" | "canceled">>,
  Expect<Equal<WorkflowDetail["issues"], { kind: "no_agent" | "no_steps"; stepId: string | null }[]>>,
];
