import type { ArtifactComment, ArtifactRecord, ArtifactVersion } from "../artifacts/types.ts";
import type { AttentionRun } from "../attention/types.ts";
import type { AccessStore } from "../authz/types.ts";
import type { BillingStore, RatedResource } from "../billing/types.ts";
import type { SignalTx } from "../brain/signals.ts";
import type { BrainTx } from "../brain/types.ts";
import type { ClientStore, ClientTx } from "../clients/types.ts";
import type { ConductTx } from "../conduct/types.ts";
import type { DirectoryStore } from "../directory/types.ts";
import type { GalleryInstallationRecord, GalleryItemRecord } from "../gallery/types.ts";
import type {
  AgentArea,
  AgentRecord,
  ApprovalRecord,
  Autonomy,
  ConversationRecord,
  DoneWhen,
  InboxItem,
  QueuedMessageRecord,
  RunDetail,
  RunPurpose,
  RunQueue,
  RunRecord,
  UndoPrice,
} from "../harness/types.ts";
import type {
  FileMeta,
  FileRecord,
  ModelUsageRow,
  ReviewRow,
  RoiBaseline,
  RoutineKind,
  RoutineRecord,
  UsageRow,
} from "../insights/types.ts";
import type { EntityKind, MapEntity, MapFact, MapLink } from "../map/types.ts";
import type { McpConnectionRecord, McpToolDefinition, McpToolRecord } from "../mcp/types.ts";
import type {
  Finding,
  MiniAppData,
  MiniAppRecord,
  MiniAppVersion,
  Publication,
  PublicationStatus,
  PublicMiniApp,
} from "../miniapps/types.ts";
import type { ModelConnectionRecord, ModelTeam, ServedModel, WorkKind } from "../models/types.ts";
import type { NewOrganization, OrganizationProfile } from "../onboarding/types.ts";
import type { AgentDefaults, MemoryRecord } from "../settings/types.ts";
import type { NewSkill, SkillRecord, SkillStatus } from "../skills/types.ts";
import type { StaffStore } from "../staff/types.ts";
import type { OrgTableRecord, OrgTableRow, TableColumn, TableHistoryEntry } from "../tables/types.ts";
import type { TaskRequest } from "../tasks/types.ts";
import type { AgentStats, DoneForMeItem, MemberActivity } from "../views/types.ts";
import type { NewProxyProfile, ProxyProfileRecord } from "../web/types.ts";
import type { WebhookDeliveryRecord, WebhookEndpointRecord, WebhookQueue } from "../webhooks/types.ts";
import type { WorkflowQueue, WorkflowTx } from "../workflows/types.ts";

export type EnvironmentName = "live" | "test";

/** Quem faz o pedido. Nesta spec vem da identidade de desenvolvimento; na 003, da sessão. */
export interface Identity {
  readonly userId: string;
  readonly via: "dev" | "session" | "api_key" | "client";
  /**
   * Chave de API (spec 007): permissões que a chave permite (a pessoa nunca passa disso; `authorize` intersecta) e o workspace e o
   * ambiente a que ela está presa.
   */
  readonly apiKey?: {
    readonly id: string;
    readonly scopes: readonly string[];
    readonly workspaceId: string;
    readonly environment: EnvironmentName;
  };
  /** Pedido que chegou por um cliente MCP (spec 116). */
  readonly origin?: RequestOrigin;
}

/** De onde veio o pedido, quando não foi a tela: entra em `data` de tudo que a auditoria gravar. */
export type RequestOrigin = {
  readonly via: "mcp";
  readonly connectionId: string | null;
  readonly apiKeyId: string | null;
};

/** Onde o pedido opera, resolvido no servidor depois de conferir a membresia (spec 002, data-model.md). */
export interface TenantContext {
  readonly userId: string;
  readonly partnerId: string;
  readonly enterpriseId: string;
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly environment: EnvironmentName;
  /** A pessoa vê o trabalho de todos no workspace (permissão visibility.all); sem isso vale a régua de times (spec 133). */
  readonly seesAll?: boolean;
  readonly origin?: RequestOrigin;
}

export type WorkspacePlacement = Pick<TenantContext, "partnerId" | "enterpriseId" | "organizationId" | "workspaceId">;

export interface Reach {
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly twoFactorEnabled: boolean;
  };
  readonly organizations: readonly {
    readonly id: string;
    readonly name: string;
    readonly role: "owner" | "member";
    readonly requireTwoFactor: boolean;
    /** Acesso de leitura do suporte WWA em andamento (spec 008): até quando e por quê. */
    readonly supportAccess: { readonly until: Date; readonly reason: string } | null;
    readonly enterprise: { readonly id: string; readonly name: string };
    readonly workspaces: readonly { readonly id: string; readonly name: string; readonly slug: string }[];
  }[];
}

export interface NoteRecord {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly environment: EnvironmentName;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AuditRecord {
  readonly id: string;
  readonly actorId: string;
  readonly actorKind: "person" | "agent";
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly at: Date;
  readonly environment: EnvironmentName;
}

export interface NewAudit {
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly data?: Readonly<Record<string, unknown>>;
}

/** Operações dentro de uma transação já presa ao tenant (o banco aplica o RLS com o mesmo contexto). */
export interface TenantTx extends ClientTx, BrainTx, SignalTx, WorkflowTx, ConductTx {
  /** Mini apps (specs 122 e 123). */
  listMiniApps(): Promise<MiniAppRecord[]>;
  getMiniApp(
    id: string,
  ): Promise<{ app: MiniAppRecord; versions: MiniAppVersion[]; publications: Publication[] } | null>;
  /** Aprova estas capacidades em nome da pessoa do contexto; `null` se o app não existe. */
  approveMiniApp(id: string, capabilities: readonly string[]): Promise<MiniAppRecord | null>;
  listMiniAppData(appId: string): Promise<MiniAppData[]>;
  insertMiniAppData(appId: string, data: Readonly<Record<string, unknown>>): Promise<MiniAppData>;
  insertPublication(input: {
    appId: string;
    version: number;
    token: string;
    expiresAt: Date;
    findings: readonly Finding[];
  }): Promise<Publication>;
  getPublication(id: string): Promise<Publication | null>;
  /** Muda o estado em nome da pessoa do contexto; `null` se não existe. */
  setPublicationStatus(id: string, status: PublicationStatus): Promise<Publication | null>;
  /** Nome, site, CNPJ, perfil e sugestões da organização do contexto (spec 105). */
  getOrganizationProfile(): Promise<OrganizationProfile>;
  listProxyProfiles(): Promise<ProxyProfileRecord[]>;
  /** Perfil e as credenciais cifradas; `null` se não existe no tenant. */
  getProxyProfile(id: string): Promise<{ profile: ProxyProfileRecord; credentialsSealed: string | null } | null>;
  getDefaultProxyProfile(): Promise<{ profile: ProxyProfileRecord; credentialsSealed: string | null } | null>;
  /** Cria o perfil; se for padrão, desmarca o padrão anterior. Lança `ProxyNameTaken` se o nome já existe. */
  insertProxyProfile(input: NewProxyProfile): Promise<ProxyProfileRecord>;
  deleteProxyProfile(id: string): Promise<boolean>;
  listNotes(limit: number): Promise<NoteRecord[]>;
  insertNote(input: { title: string; body: string }): Promise<NoteRecord>;
  updateNote(id: string, patch: { title?: string; body?: string }): Promise<NoteRecord | null>;
  deleteNote(id: string): Promise<boolean>;
  appendAudit(entry: NewAudit): Promise<void>;
  listAudit(limit: number): Promise<AuditRecord[]>;
  /** Chaves de API do workspace e ambiente do contexto (spec 007); nunca devolvem o hash. */
  listApiKeys(): Promise<ApiKeyRecord[]>;
  insertApiKey(input: {
    name: string;
    prefix: string;
    secretHash: string;
    scopes: readonly string[];
  }): Promise<ApiKeyRecord>;
  revokeApiKey(id: string): Promise<boolean>;
  /** Marca o início de uma escrita idempotente; diz se é nova, repetida (com a resposta guardada), em andamento ou conflitante. */
  idempotencyBegin(input: { apiKeyId: string; key: string; requestHash: string }): Promise<IdempotencyBegin>;
  idempotencyFinish(input: { apiKeyId: string; key: string; status: number; body: unknown }): Promise<void>;
  /** Agentes e execuções (spec 010). */
  listAgents(): Promise<AgentRecord[]>;
  insertAgent(input: {
    name: string;
    instructions: string;
    model: string;
    area: AgentArea;
    work?: WorkKind | null;
    autonomy?: Autonomy;
    reviewDeliveries?: boolean;
  }): Promise<AgentRecord>;
  /** Muda só o que veio; `null` se o agente não existe neste workspace e ambiente. */
  updateAgent(
    id: string,
    patch: { model?: string; work?: WorkKind | null; autonomy?: Autonomy; reviewDeliveries?: boolean },
  ): Promise<AgentRecord | null>;
  /** Chaves de fornecedor de modelo (spec 131), lacradas; uma por fornecedor. */
  listModelConnections(): Promise<ModelConnectionRecord[]>;
  saveModelConnection(input: {
    vendor: string;
    keySealed: string;
    keyHint: string;
    models: readonly ServedModel[];
  }): Promise<ModelConnectionRecord>;
  /** Apaga a chave e mantém a linha; `false` se não havia. */
  removeModelConnection(vendor: string): Promise<boolean>;
  /** Apps liberados por agente (spec 138). `false` se o agente não existe. */
  listAgentConnections(): Promise<{ agentId: string; connectionId: string }[]>;
  setAgentConnections(agentId: string, connectionIds: readonly string[]): Promise<boolean>;
  /** `null` se o agente não existe neste workspace e ambiente. */
  insertRun(input: {
    agentId: string;
    input: string;
    budgetMicros: number | null;
    doneWhen: DoneWhen | null;
    conversationId?: string | null;
    /** Rotina que gerou a execução (agenda, spec 141). */
    routineId?: string | null;
    /** Leitura de uma fonte do Cérebro (spec 097); sem isso, uma tarefa comum. */
    purpose?: RunPurpose;
  }): Promise<RunRecord | null>;
  /** Tarefa pedida pela API (spec 107); `false` se a resposta anterior já foi continuada. */
  insertTaskRequest(input: {
    runId: string;
    previousRunId: string | null;
    metadata: Readonly<Record<string, string>>;
  }): Promise<boolean>;
  getTaskRequest(runId: string): Promise<TaskRequest | null>;
  /** Conversas e fila de mensagens (spec 152). */
  listConversations(agentId: string | null): Promise<ConversationRecord[]>;
  /** `null` se o agente não existe neste workspace e ambiente. */
  insertConversation(input: {
    agentId: string;
    title: string;
    delivery: "queue" | "steer";
  }): Promise<ConversationRecord | null>;
  getConversation(id: string): Promise<ConversationRecord | null>;
  listConversationRuns(conversationId: string): Promise<RunRecord[]>;
  /** Mensagens que ainda esperam (na fila ou para direcionar), na ordem. */
  listQueue(conversationId: string): Promise<QueuedMessageRecord[]>;
  activeConversationRun(conversationId: string): Promise<RunRecord | null>;
  /** Acrescenta no fim da fila (posição = maior + 1). `held` e `reply` são do handoff (spec 015). */
  insertQueuedMessage(input: {
    conversationId: string;
    body: string;
    status: "queued" | "steer_pending" | "started" | "held" | "sent";
    runId: string | null;
    kind?: "inbound" | "reply";
  }): Promise<QueuedMessageRecord>;
  /** Mensagens que ficaram com a pessoa e as respostas dela, na ordem (spec 015). */
  listExchanges(conversationId: string): Promise<QueuedMessageRecord[]>;
  /** Inbox do workspace e ambiente (spec 015), mais recente primeiro. */
  listInbox(): Promise<InboxItem[]>;
  /** Visões de convivência (spec 134). */
  /**
   * Fila de atenção (spec 135): toda execução que espera aprovação e, desde `since`, as que a pessoa do contexto pediu (ou cujo agente é dela)
   * e que travaram ou ficaram por conferir, menos as que ela já viu e as que a conversa já passou adiante.
   */
  listAttentionRuns(since: Date, limit: number): Promise<AttentionRun[]>;
  /** `false` se a execução não existe neste workspace e ambiente. */
  markAttentionSeen(runId: string): Promise<boolean>;
  /** Propostas de agentes que esperam uma pessoa no Mapa Vivo. */
  mapProposals(): Promise<{ count: number; oldest: Date | null }>;
  listRunsRequestedBy(userId: string, limit: number): Promise<DoneForMeItem[]>;
  listAgentStats(): Promise<AgentStats[]>;
  listMemberActivity(): Promise<MemberActivity[]>;
  /** Galeria (spec 137): o catálogo é da plataforma; o recibo é do workspace. */
  listGalleryItems(): Promise<GalleryItemRecord[]>;
  insertGalleryInstallation(input: {
    itemId: string;
    versionId: string;
    version: string;
    packageHash: string;
    agentId: string;
    permissions: GalleryInstallationRecord["permissions"];
  }): Promise<GalleryInstallationRecord>;
  listGalleryInstallations(): Promise<GalleryInstallationRecord[]>;
  /** Gateway MCP (spec 127). */
  listMcpConnections(): Promise<McpConnectionRecord[]>;
  insertMcpConnection(input: {
    name: string;
    url: string;
    scope: "workspace" | "personal";
  }): Promise<McpConnectionRecord>;
  getMcpConnection(id: string): Promise<McpConnectionRecord | null>;
  updateMcpConnection(
    id: string,
    patch: {
      status?: McpConnectionRecord["status"];
      authSealed?: string | null;
      pendingSealed?: string | null;
      lastError?: string | null;
      checkedAt?: Date;
      consecutiveFailures?: number;
      lastOkAt?: Date;
    },
  ): Promise<void>;
  listMcpTools(connectionId: string | null): Promise<McpToolRecord[]>;
  getMcpTool(id: string): Promise<McpToolRecord | null>;
  insertMcpTool(input: {
    connectionId: string;
    name: string;
    definition: McpToolDefinition;
    definitionHash: string;
    undo: UndoPrice;
  }): Promise<McpToolRecord>;
  updateMcpTool(
    id: string,
    patch: {
      definition?: McpToolDefinition;
      definitionHash?: string;
      undo?: UndoPrice;
      status?: McpToolRecord["status"];
      pendingDefinition?: McpToolDefinition | null;
      pendingHash?: string | null;
    },
  ): Promise<void>;
  /** Assume (pessoa do contexto) ou devolve (`null`) a conversa; o banco confere quem pode. */
  setConversationHandler(id: string, handledBy: string | null): Promise<"ok" | "not_found" | "conflict">;
  getQueuedMessage(id: string): Promise<QueuedMessageRecord | null>;
  updateQueuedMessage(
    id: string,
    patch: { body?: string; position?: number; status?: "queued" | "steer_pending" | "removed" },
  ): Promise<boolean>;
  /** Partes em que o Chefe dividiu a execução (spec 102), na ordem. */
  listParts(runId: string): Promise<RunRecord[]>;
  listRuns(limit: number): Promise<RunRecord[]>;
  /** Artefatos de tipo (spec 121). */
  listArtifacts(): Promise<ArtifactRecord[]>;
  getArtifact(
    id: string,
  ): Promise<{ artifact: ArtifactRecord; versions: ArtifactVersion[]; comments: ArtifactComment[] } | null>;
  insertArtifactComment(input: {
    artifactId: string;
    version: number;
    excerpt: string;
    body: string;
    runId: string;
  }): Promise<ArtifactComment>;
  /** Skills (specs 148 e 149). */
  listSkills(): Promise<SkillRecord[]>;
  insertSkill(skill: NewSkill): Promise<SkillRecord>;
  setSkillStatus(id: string, status: SkillStatus): Promise<void>;
  setAgentSkill(agentId: string, skillId: string, enabled: boolean): Promise<void>;
  deleteSkill(id: string): Promise<boolean>;
  /** Painéis, agenda e biblioteca (specs 141, 142 e 143). */
  listUsage(since: Date): Promise<UsageRow[]>;
  listModelUsage(since: Date): Promise<ModelUsageRow[]>;
  /** Revisões cruzadas do período (spec 132). */
  listReviews(since: Date): Promise<ReviewRow[]>;
  listRoiBaselines(): Promise<RoiBaseline[]>;
  setRoiBaseline(input: RoiBaseline): Promise<void>;
  listRoutines(): Promise<RoutineRecord[]>;
  /** `null` se o agente não existe neste workspace e ambiente. */
  insertRoutine(input: {
    agentId: string;
    task: string;
    kind: RoutineKind;
    atTime: string | null;
    weekday: number | null;
    everyHours: number | null;
    timezone: string;
    nextRunAt: Date;
    doneWhen: DoneWhen | null;
    purpose?: RoutineRecord["purpose"];
  }): Promise<RoutineRecord | null>;
  updateRoutine(id: string, patch: { paused: boolean; nextRunAt: Date }): Promise<void>;
  deleteRoutine(id: string): Promise<void>;
  listFiles(filter: { agentId: string | null; query: string | null }): Promise<FileMeta[]>;
  getFile(id: string): Promise<FileRecord | null>;
  deleteFile(id: string): Promise<boolean>;
  /** Mapa Vivo (spec 100): pessoas afirmam direto (aceito); propostas de agentes vêm pela execução. */
  listMapEntities(): Promise<MapEntity[]>;
  listMapFacts(): Promise<MapFact[]>;
  listMapLinks(): Promise<MapLink[]>;
  upsertMapEntity(kind: EntityKind, name: string): Promise<MapEntity>;
  insertMapFact(entityId: string, text: string): Promise<MapFact | null>;
  /** `null` se uma das entidades não existe; `"duplicate"` se a mesma ligação já existe. */
  insertMapLink(fromId: string, toId: string, relation: string): Promise<MapLink | null | "duplicate">;
  /** Só decide o que está como proposta. */
  decideMapItem(kind: "fact" | "link", id: string, decision: "accepted" | "rejected"): Promise<boolean>;
  /** Padrões dos agentes e memória (spec 147). */
  getAgentDefaults(): Promise<AgentDefaults>;
  setAgentDefaults(input: {
    area: AgentArea;
    runBudgetMicros: number | null;
    modelTeam: ModelTeam;
    reviewDeliveries: boolean;
  }): Promise<AgentDefaults>;
  /** `false` se o agente não existe neste workspace e ambiente. */
  setAgentRunBudget(agentId: string, runBudgetMicros: number | null): Promise<boolean>;
  listMemories(filter: { agentId: string | null; query: string | null }): Promise<MemoryRecord[]>;
  /** `null` se o agente não existe neste workspace e ambiente. */
  insertMemory(agentId: string, content: string): Promise<MemoryRecord | null>;
  updateMemory(id: string, content: string): Promise<MemoryRecord | null>;
  /** Marca ou desmarca "sempre lembrar"; `full` quando o que o agente tem marcado passaria de `max` letras (spec 170). */
  pinMemory(id: string, pinned: boolean, max: number): Promise<MemoryRecord | "full" | null>;
  deleteMemory(id: string): Promise<boolean>;
  /** Apaga (exclusão lógica) toda memória que contém o termo; devolve quantas. */
  forgetMemories(term: string): Promise<number>;
  /** Tabelas da organização (spec 151): o armazenamento guarda; quem pode ler e escrever o núcleo decide. */
  listOrgTables(): Promise<OrgTableRecord[]>;
  getOrgTable(id: string): Promise<OrgTableRecord | null>;
  insertOrgTable(input: { name: string; columns: readonly TableColumn[] }): Promise<OrgTableRecord | "name_taken">;
  updateOrgTableColumns(id: string, columns: readonly TableColumn[]): Promise<void>;
  setOrgTableGrant(tableId: string, teamId: string, access: "read" | "write" | null): Promise<void>;
  listOrgTableRows(tableId: string): Promise<OrgTableRow[]>;
  insertOrgTableRow(tableId: string, data: Readonly<Record<string, unknown>>): Promise<OrgTableRow>;
  updateOrgTableRow(
    tableId: string,
    rowId: string,
    data: Readonly<Record<string, unknown>>,
  ): Promise<OrgTableRow | null>;
  deleteOrgTableRow(tableId: string, rowId: string): Promise<boolean>;
  listTableHistory(tableId: string): Promise<TableHistoryEntry[]>;
  /** Times da organização em que a pessoa do contexto está. */
  listMyTeamIds(): Promise<string[]>;
  hasTeam(teamId: string): Promise<boolean>;
  /** Time ao vivo (spec 125): as execuções ativas, as criadas ou terminadas desde `since` e a mais recente de cada agente. */
  listLiveRuns(since: Date): Promise<RunRecord[]>;
  /** Nome no diretório de cada pessoa da organização (para as pontas das linhas do time ao vivo). */
  listPersonNames(): Promise<{ userId: string; name: string }[]>;
  getRun(id: string): Promise<RunDetail | null>;
  requestCancel(id: string): Promise<boolean>;
  /** Pedidos de aprovação pendentes de execuções que ainda aguardam (spec 111). */
  listApprovals(): Promise<ApprovalRecord[]>;
  /** Decide um pedido pendente como a pessoa do contexto; o banco grava no diário, audita e devolve a execução à fila. */
  decideApproval(id: string, decision: "approved" | "refused"): Promise<"ok" | "not_found" | "already_decided">;
  /** Webhooks de saída (spec 007). */
  listWebhookEndpoints(): Promise<WebhookEndpointRecord[]>;
  insertWebhookEndpoint(input: {
    url: string;
    events: readonly string[];
    secretSealed: string;
  }): Promise<WebhookEndpointRecord>;
  deleteWebhookEndpoint(id: string): Promise<boolean>;
  listWebhookDeliveries(limit: number): Promise<WebhookDeliveryRecord[]>;
  redeliverWebhook(id: string): Promise<boolean>;
  /** Põe o evento na fila de cada endpoint ativo que o assina, na mesma transação da mudança (outbox). */
  enqueueWebhookEvent(input: { type: string; data: unknown }): Promise<void>;
  /** Desfaz o registro `pending` quando a operação falhou antes de ter resposta. */
  idempotencyAbandon(input: { apiKeyId: string; key: string }): Promise<void>;
  /**
   * Debita créditos de plataforma da conta da organização pela tabela de tarifas (spec 005). `exhausted` se o saldo do ciclo não cobre;
   * nada é lançado. A referência dá idempotência.
   */
  chargeCredits(input: { resource: RatedResource; units: number; reference: string }): Promise<"ok" | "exhausted">;
  /** Devolve um débito feito com a mesma referência (o recurso falhou). */
  refundCredits(input: { resource: RatedResource; reference: string }): Promise<void>;
}

/** Porta do armazenamento de tenancy e acesso (implementada em packages/adapters/src/providers/database/<id>). */
export interface TenancyStore extends AccessStore, DirectoryStore, BillingStore, ApiKeyResolver, StaffStore {
  /** Clientes MCP (spec 116): registro, pedidos de acesso e tokens. */
  readonly clients: ClientStore;
  /** Fila de entregas de webhooks para o despachante (todos os tenants). */
  readonly webhooks: WebhookQueue;
  /** Fila de execuções do harness para o trabalhador (todos os tenants). */
  readonly runs: RunQueue;
  /** Workflows vistos pelo trabalhador e pelo endereço secreto (spec 139). */
  readonly workflows: WorkflowQueue;
  /** O que a pessoa alcança; `null` se a pessoa não existe. */
  reach(userId: string): Promise<Reach | null>;
  /**
   * Posição do workspace na hierarquia, se a pessoa é membro da organização dele e ele está ativo, com a política de 2FA da
   * organização e se a pessoa tem 2FA.
   */
  placement(
    userId: string,
    workspaceId: string,
  ): Promise<(WorkspacePlacement & { requireTwoFactor: boolean; twoFactorEnabled: boolean }) | null>;
  /**
   * Muda a política de 2FA da organização (quem pode é decidido antes por `authorize`, permissão organization.security);
   * `null` se não é membro. Audita na mesma transação.
   */
  setRequireTwoFactor(userId: string, organizationId: string, required: boolean): Promise<"ok" | null>;
  /**
   * Cria uma organização nova sob o parceiro padrão (spec 105), com uma Enterprise, o workspace "Principal" e a pessoa como dona.
   * Quem pode é decidido antes: basta estar identificado.
   */
  createOrganization(userId: string, input: NewOrganization): Promise<{ organizationId: string; workspaceId: string }>;
  /** Visitante de fora (spec 123): o app de uma publicação ativa e dentro da validade; `null` em qualquer outro caso. */
  publicMiniApp(token: string): Promise<PublicMiniApp | null>;
  /** Registro de visitante no banco do app publicado. */
  publicMiniAppSubmit(
    token: string,
    data: Readonly<Record<string, unknown>>,
  ): Promise<{ id: string } | "not_found" | "forbidden" | "invalid">;
  /** Roda `work` numa transação com o contexto de tenant aplicado; desfaz tudo se `work` falhar. */
  inTenant<A>(context: TenantContext, work: (tx: TenantTx) => Promise<A>): Promise<A>;
}

/** Porta da identidade: transforma os cabeçalhos do pedido (cookie de sessão, identidade de desenvolvimento) numa pessoa. */
export interface ApiKeyRecord {
  readonly id: string;
  readonly name: string;
  readonly prefix: string;
  readonly scopes: readonly string[];
  readonly environment: EnvironmentName;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
  readonly revokedAt: Date | null;
}

export type IdempotencyBegin =
  | { readonly state: "new" }
  | { readonly state: "replay"; readonly status: number; readonly body: unknown }
  | { readonly state: "pending" }
  | { readonly state: "conflict" };

/** Resolve uma chave de API pelo segredo (o provedor guarda só o hash). `null` se não existe, foi revogada ou o criador saiu. */
export interface ApiKeyResolver {
  resolveApiKey(secret: string): Promise<{
    readonly id: string;
    readonly userId: string;
    readonly organizationId: string;
    readonly workspaceId: string;
    readonly environment: EnvironmentName;
    readonly scopes: readonly string[];
  } | null>;
}

export interface IdentityResolver {
  resolve(headers: Headers): Promise<Identity | null>;
}

/** O primeiro resolvedor que reconhecer a pessoa vence (sessão antes da identidade de desenvolvimento). */
export function firstIdentity(...resolvers: readonly IdentityResolver[]): IdentityResolver {
  return {
    async resolve(headers) {
      for (const resolver of resolvers) {
        const identity = await resolver.resolve(headers);
        if (identity !== null) return identity;
      }
      return null;
    },
  };
}
