/** WWA+ Harness: kernel, porta de modelo e execuções duráveis (specs 010 e 041, fase E3-001). */

import type { ArtifactWrite, ArtifactWriteResult } from "../artifacts/types.ts";
import type {
  FlagResult,
  NewSignal,
  SignalCloseResult,
  SignalOutcome,
  SignalPart,
  SignalRuns,
} from "../brain/signals.ts";
import type { BrainCandidates, BrainEntry, BrainPart, BrainRuns, BrainWriteResult } from "../brain/types.ts";
import type { ConductFinding, ConductRule } from "../conduct/types.ts";
import type { DueRoutine } from "../insights/types.ts";
import type { MapProposal, MapProposeResult } from "../map/types.ts";
import type { McpToolDefinition } from "../mcp/types.ts";
import type { MiniAppWrite, MiniAppWriteResult } from "../miniapps/types.ts";
import type { Effort, ModelEntry, ModelRole, ServedModel, WorkKind } from "../models/types.ts";
import type { AgentNote, RememberResult } from "../settings/notes.ts";
import type { AgentTable, AgentTableRows, TableUpdateResult } from "../tables/agent.ts";
import type { TableInsertResult } from "../tables/types.ts";
import type { EnvironmentName } from "../tenancy/types.ts";

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

/** O que o modelo decidiu num turno: responder (fim) ou pedir ferramentas. */
export type ModelTurn =
  | { readonly type: "final"; readonly text: string }
  | { readonly type: "tools"; readonly text: string; readonly calls: readonly ToolCall[] };

export type ModelMessage =
  | { readonly role: "system"; readonly content: string }
  /** `origin`: de onde veio a mensagem da pessoa além da tarefa (histórico da conversa, direcionamento, feedback da verificação). */
  | { readonly role: "user"; readonly content: string; readonly origin?: "history" | "steer" | "feedback" }
  /** `replay`: o turno como o fornecedor o devolveu; volta igual, e só para o mesmo modelo (spec 131, R7). */
  | {
      readonly role: "assistant";
      readonly content: string;
      readonly calls?: readonly ToolCall[];
      readonly replay?: ModelReplay;
    }
  | { readonly role: "tool"; readonly callId: string; readonly name: string; readonly content: string };

/** Conteúdo original de um turno (raciocínio cifrado, assinaturas), que o fornecedor exige de volta na chamada seguinte. */
export interface ModelReplay {
  readonly model: string;
  readonly content: unknown;
}

/**
 * Preço de desfazer (doc 28 §4, spec 111): um clique, com limpeza ou sem desfazer. Ferramenta sem preço declarado conta como sem desfazer.
 */
export type UndoPrice = "one_click" | "cleanup" | "none";

export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly undo?: UndoPrice;
  /** Permissão que a pessoa que começou a cadeia precisa ter para a ferramenta rodar (spec 152). */
  readonly requires?: string;
  /** Ferramenta de exemplo, sem efeito real: só o modelo de demonstração a recebe. */
  readonly sample?: true;
}

/** Um agente do time que o Chefe pode chamar (spec 102). */
export interface TeamMate {
  readonly name: string;
  readonly area: AgentArea;
  readonly title: string | null;
}
/** Uma parte do pedido, para um agente. */
export interface WorkPart {
  readonly agent: string;
  readonly task: string;
}
/** Como a parte terminou. `part` é a posição (a partir de 1); parte que não pôde ser criada não aparece. */
export interface PartResult {
  readonly part: number;
  readonly agent: string;
  readonly status: RunStatus;
  readonly closing: Closing | null;
  readonly output: string | null;
  /** Por que falhou ou parou, quando não entregou: o Chefe diz o que ficou pendente em vez de calar. */
  readonly error: string | null;
  readonly escalation: Escalation | null;
}
/** A execução dividiu o trabalho e espera as partes: o trabalhador a solta, e ela volta à fila quando a última termina. */
export class WaitingForTeam extends Error {
  constructor() {
    super("esperando o time");
    this.name = "WaitingForTeam";
  }
}

/** Um arquivo da biblioteca, sem o texto. `at` em ISO 8601. */
export interface StoredFile {
  readonly id: string;
  readonly name: string;
  readonly at: string;
}

/** O que o harness oferece às ferramentas durante a execução. */
export interface ToolContext {
  /** Divide o pedido entre agentes do time (spec 102). Lança `WaitingForTeam` enquanto houver parte em aberto. */
  splitWork(parts: readonly WorkPart[]): Promise<readonly PartResult[]>;
  /** Delega uma tarefa a outro agente do mesmo workspace; a cadeia de quem pediu segue junto. `null` se o agente não existe. */
  delegate(agentName: string, task: string): Promise<string | null>;
  /** Insere uma linha numa tabela da organização como o agente (spec 151): o agente precisa estar num time com acesso de escrita. */
  tableInsert(table: string, values: Readonly<Record<string, unknown>>): Promise<TableInsertResult>;
  /** Tabelas ao alcance do agente e de quem pediu, as linhas e a correção de uma delas (spec 170). */
  tables(): Promise<readonly AgentTable[]>;
  tableRows(tableId: string, max: number): Promise<AgentTableRows | null>;
  tableUpdate(tableId: string, rowId: string, values: Readonly<Record<string, unknown>>): Promise<TableUpdateResult>;
  /** As anotações do agente e guardar uma, no lugar de outra ou não (specs 147 e 170). */
  notes(): Promise<readonly AgentNote[]>;
  remember(content: string, replaces: string | null): Promise<RememberResult>;
  /** Arquivos da biblioteca, do mais novo ao mais antigo, e o texto de um (spec 170). */
  files(): Promise<readonly StoredFile[]>;
  fileText(fileId: string): Promise<string | null>;
  /** Propõe uma entidade, um fato ou uma ligação no Mapa Vivo (spec 100). */
  mapPropose(proposal: MapProposal): Promise<MapProposeResult>;
  /** Salva um arquivo do agente na biblioteca (spec 143); devolve o id. */
  saveFile(name: string, mime: string, content: string): Promise<string>;
  /** Cria um artefato de tipo ou grava a próxima versão (spec 121). */
  artifactWrite(input: ArtifactWrite): Promise<ArtifactWriteResult>;
  /** Cria um mini app ou grava a próxima versão (spec 122); as verificações rodam antes, na ferramenta. */
  appWrite(input: MiniAppWrite): Promise<MiniAppWriteResult>;
  /** Cérebro (spec 097): a parte que esta execução lê, a gravação dela e a busca. */
  brainPart(): Promise<BrainPart | null>;
  brainWrite(entries: readonly BrainEntry[]): Promise<BrainWriteResult>;
  brainSearch(terms: readonly string[]): Promise<BrainCandidates>;
  /** Fábrica de conhecimento (spec 117): sinalizar, e o sinal que esta execução do Curador resolve. */
  flagKnowledge(signal: NewSignal): Promise<FlagResult>;
  signalPart(): Promise<SignalPart | null>;
  signalClose(outcome: SignalOutcome): Promise<SignalCloseResult>;
}

/**
 * `brain_reading` lê uma fonte do Cérebro (spec 097) e `brain_curation` resolve um sinal (spec 117): cada uma só alcança as próprias
 * ferramentas.
 */
export type RunPurpose = "task" | "brain_reading" | "brain_curation";

/** Elo da cadeia de quem pediu (spec 152): a primeira é sempre a pessoa que começou. */
export interface ChainLink {
  readonly kind: "person" | "agent";
  readonly id: string;
}

/** Porta do modelo (spec 131): um provedor atende as entradas do catálogo que a credencial dele alcança. */
export interface ModelProvider {
  /** Fornecedor (`simulated`, `openai`…); no gateway, o id do gateway. */
  readonly id: string;
  /** Modelos que ele atende. Sem a lista, atende o prefixo `<id>/`. */
  readonly entries?: readonly ModelEntry[];
  complete(input: {
    /** Id do catálogo, `fornecedor/modelo`. */
    model: string;
    messages: readonly ModelMessage[];
    tools: readonly ToolSpec[];
    effort?: Effort | null;
    signal?: AbortSignal;
  }): Promise<ModelAnswer>;
}
export interface ModelAnswer {
  readonly turn: ModelTurn;
  readonly usage?: { readonly inputTokens: number; readonly outputTokens: number };
  /** Modelo que de fato respondeu, como o fornecedor informou. */
  readonly model?: string;
  readonly replay?: unknown;
}

/** Autonomia do agente (spec 138), aplicada pelo harness: só consulta; pergunta antes de tudo; faz sozinho o que dá para desfazer. */
export const AUTONOMIES = ["read_only", "ask", "undoable"] as const;
export type Autonomy = (typeof AUTONOMIES)[number];

/** App liberado para o agente da execução, com o token lacrado (spec 138). */
export interface RunApp {
  readonly connectionId: string;
  readonly name: string;
  readonly url: string;
  readonly authSealed: string | null;
  readonly tools: readonly {
    readonly name: string;
    readonly definition: McpToolDefinition;
    readonly undo: UndoPrice;
  }[];
}
/** O que a execução pode usar; os segredos chegam lacrados. */
export interface RunResources {
  readonly models: readonly {
    readonly vendor: string;
    readonly keySealed: string;
    readonly models: readonly ServedModel[];
  }[];
  readonly apps: readonly RunApp[];
}

/** Ferramenta do harness. `run` pode demorar; o resultado volta como texto para o modelo. */
export interface HarnessTool {
  readonly spec: ToolSpec;
  /** Só agentes destas áreas recebem a ferramenta; sem a lista, todos. */
  readonly areas?: readonly AgentArea[];
  /** De qual app de fora vem o resultado: o modelo o recebe marcado como dado, nunca como ordem (spec 127). */
  readonly source?: string;
  run(args: Readonly<Record<string, unknown>>, signal: AbortSignal, context: ToolContext): Promise<string>;
}

/** Recibo de uma ação com efeito que rodou (spec 111): assinado em Ed25519 sobre o JSON canônico de `receipt`. */
export interface ActionReceipt {
  readonly version: 1;
  readonly runId: string;
  readonly callId: string;
  readonly tool: string;
  readonly undo: UndoPrice;
  readonly argumentsSha256: string;
  readonly resultSha256: string;
  readonly approvalId: string | null;
  readonly approvedBy: string | null;
  readonly issuedAt: string;
}
export interface SignedReceipt {
  readonly receipt: ActionReceipt;
  /** Assinatura Ed25519 em base64url. */
  readonly signature: string;
  /** Chave pública Ed25519 crua em base64url (quem confere compara com a chave publicada da plataforma). */
  readonly publicKey: string;
}

/** Uso de um turno do modelo; `costMicros` é o custo estimado em micro-dólares pela tabela de preços (spec 043). */
export interface TurnUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costMicros: number;
}

/** "Concluído quando" (spec 110): catálogo fechado nesta fase, um resultado de ferramenta que contém um texto. */
export interface DoneWhen {
  readonly tool: string;
  readonly contains: string;
}
/** Fechamento da execução (spec 110): ENTREGUE com evidência, PRECISA CONFERIR sem como verificar, BLOQUEADO na escalada. */
export type Closing = "delivered" | "needs_review" | "blocked";
export interface Evidence {
  readonly tool: string;
  readonly callId: string;
  readonly output: string;
}

/** Parecer de um revisor (spec 132). `failed`: não respondeu ou não veio no formato; nunca conta como aprovação. */
export interface ReviewOpinion {
  /** Quem criou o modelo, não o gateway que o entrega. */
  readonly vendor: string;
  readonly requested: string;
  readonly model: string;
  readonly effort: Effort | null;
  readonly verdict: "approve" | "problem" | "failed";
  readonly findings: readonly string[];
  readonly usage: TurnUsage;
}
/** Revisão cruzada de uma ação sem desfazer (`callId`) ou da entrega (`null`). O código conta o consenso; ninguém desempata. */
export interface CrossReview {
  readonly callId: string | null;
  readonly outcome: "approved" | "split" | "flagged" | "incomplete" | "unavailable";
  /** Por que não houve revisão: faltam dois fornecedores além do executor, ou o teto de gasto acabou. */
  readonly why: "vendors" | "budget" | null;
  readonly opinions: readonly ReviewOpinion[];
}

/** Por que a execução parou e precisa da pessoa (spec 043): teto de gasto ou o mesmo resultado duas vezes. */
export type Escalation =
  | {
      readonly reason: "verification_failed";
      readonly expected: string;
      readonly seen: string;
      readonly attempts: number;
    }
  /** Insistiu em algo que uma regra da empresa barra (spec 073). */
  | { readonly reason: "conduct"; readonly rule: string; readonly seen: string; readonly attempts: number }
  | { readonly reason: "budget"; readonly spentMicros: number; readonly budgetMicros: number }
  | {
      readonly reason: "repeated_result";
      readonly tool: string;
      readonly arguments: Readonly<Record<string, unknown>>;
      readonly result: string;
      readonly attempts: number;
    };

/** Evento do diário. A ordem (`seq`) é a do banco; o kernel só lê `kind` e `data`. */
export type JournalEvent =
  | {
      readonly seq: number;
      readonly kind: "model_turn";
      readonly data: {
        readonly turn: ModelTurn;
        readonly usage?: TurnUsage;
        /** Papel, modelo pedido, modelo que respondeu e esforço (spec 131). */
        readonly role?: ModelRole;
        readonly requested?: string;
        readonly model?: string;
        readonly effort?: Effort | null;
        readonly replay?: ModelReplay;
        /** O texto feriu uma regra da empresa (spec 073): não vale como resposta e não sai daqui. */
        readonly conduct?: ConductFinding;
      };
    }
  | {
      readonly seq: number;
      readonly kind: "tool_result";
      readonly data: {
        readonly callId: string;
        readonly name: string;
        readonly output: string;
        readonly refused?: boolean;
        /** A regra da empresa que barrou a ação (spec 073). */
        readonly conduct?: ConductFinding;
      };
    }
  | {
      readonly seq: number;
      readonly kind: "approval_requested";
      readonly data: {
        readonly approvalId: string;
        readonly callId: string;
        readonly tool: string;
        readonly arguments: Readonly<Record<string, unknown>>;
      };
    }
  | {
      readonly seq: number;
      readonly kind: "approval";
      readonly data: {
        readonly approvalId: string;
        readonly callId: string;
        readonly decision: "approved" | "refused";
        readonly decidedBy: string;
        readonly decidedAt: string;
      };
    }
  | { readonly seq: number; readonly kind: "review"; readonly data: CrossReview }
  | { readonly seq: number; readonly kind: "receipt"; readonly data: SignedReceipt }
  | { readonly seq: number; readonly kind: "steer"; readonly data: { readonly body: string } }
  | {
      readonly seq: number;
      readonly kind: "verification";
      readonly data: { readonly passed: false; readonly expected: string; readonly seen: string };
    }
  | {
      readonly seq: number;
      readonly kind: "resumed";
      /** `notes`: as anotações do agente que entraram nas instruções (spec 170); só os ids. */
      readonly data: { readonly worker: string; readonly claim: number; readonly notes?: readonly string[] };
    };

export interface ClaimedRun {
  readonly runId: string;
  readonly token: number;
  readonly model: string;
  readonly instructions: string;
  readonly input: string;
  readonly maxSteps: number;
  /** Teto de gasto da execução em micro-dólares (null = sem teto além dos passos máximos). */
  readonly budgetMicros: number | null;
  readonly doneWhen: DoneWhen | null;
  /**
   * Turnos anteriores da conversa (spec 152), do mais antigo ao mais novo; mensagens que ficaram com a pessoa vêm só com `input`, e as
   * respostas dela só com `output` (spec 015).
   */
  readonly history: readonly { readonly input: string | null; readonly output: string | null }[];
  readonly requesterChain: readonly ChainLink[];
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly agentId: string;
  readonly area: AgentArea;
  /** Tipo de trabalho; `null` = o típico da área. */
  readonly work: WorkKind | null;
  readonly autonomy: Autonomy;
  readonly purpose: RunPurpose;
  /** As regras da empresa que valem agora (spec 073). */
  readonly conduct: readonly ConductRule[];
  /** A entrega também passa por dois revisores (spec 132): ligado no agente ou no workspace. */
  readonly reviewDeliveries: boolean;
}

/** Fila de execuções vista pelo trabalhador (no Postgres, funções do papel wwa_owner com aluguel e fencing). */
export interface RunQueue extends BrainRuns, SignalRuns {
  claim(worker: string, leaseSeconds: number): Promise<ClaimedRun | null>;
  journal(runId: string, token: number): Promise<JournalEvent[]>;
  /** Grava um passo; lança `LeaseLost` se o aluguel foi perdido. */
  append(runId: string, token: number, kind: JournalEvent["kind"], data: unknown): Promise<number>;
  /** Chaves de modelo e apps que a execução pode usar (specs 131 e 138); lança `LeaseLost` se o aluguel foi perdido. */
  resources(runId: string, token: number): Promise<RunResources>;
  /** Guarda o token renovado de um app liberado para o agente. */
  saveConnectionAuth(runId: string, token: number, connectionId: string, authSealed: string): Promise<boolean>;
  heartbeat(runId: string, token: number, leaseSeconds: number): Promise<"ok" | "lost" | "canceled">;
  /** Consome as mensagens direcionadas ao turno (spec 152): viram eventos `steer` no diário, na ordem da fila. */
  takeSteers(runId: string, token: number): Promise<{ seq: number; body: string }[]>;
  /** Cria a execução filha para outro agente com a cadeia estendida (spec 152). */
  delegate(runId: string, token: number, agentName: string, task: string): Promise<string | null>;
  /** Agentes ativos do workspace que a execução pode chamar (spec 102). */
  team(runId: string, token: number): Promise<TeamMate[]>;
  /** Divide em partes uma vez por chamada; `null` = há parte em aberto, e o aluguel já foi solto. */
  split(runId: string, token: number, callId: string, parts: readonly WorkPart[]): Promise<PartResult[] | null>;
  /** Rotinas vencidas e o disparo de uma vez (agenda, spec 141); `null` se outra já disparou. */
  dueRoutines(limit: number): Promise<DueRoutine[]>;
  fireRoutine(id: string, expected: Date, next: Date): Promise<string | null>;
  /** Escreve um artefato como o agente da execução (spec 121). */
  artifactWrite(runId: string, token: number, input: ArtifactWrite): Promise<ArtifactWriteResult>;
  /** Mini app escrito como o agente da execução (spec 122). */
  appWrite(runId: string, token: number, input: MiniAppWrite): Promise<MiniAppWriteResult>;
  /** Salva um arquivo como o agente da execução (spec 143). */
  saveFile(runId: string, token: number, name: string, mime: string, content: string): Promise<string>;
  /** Propõe no Mapa Vivo como o agente da execução (spec 100). */
  mapPropose(runId: string, token: number, proposal: MapProposal): Promise<MapProposeResult>;
  /** Anotações do agente da execução: as que ele tem e guardar outra (specs 147 e 170). */
  notes(runId: string, token: number): Promise<AgentNote[]>;
  remember(runId: string, token: number, content: string, replaces?: string | null): Promise<RememberResult>;
  /** Tabelas e arquivos vistos pela execução (spec 170); `null` = a execução não alcança. */
  tables(runId: string, token: number): Promise<AgentTable[]>;
  tableRows(runId: string, token: number, tableId: string, max: number): Promise<AgentTableRows | null>;
  tableUpdate(
    runId: string,
    token: number,
    tableId: string,
    rowId: string,
    values: Readonly<Record<string, unknown>>,
  ): Promise<TableUpdateResult>;
  files(runId: string, token: number): Promise<StoredFile[]>;
  fileText(runId: string, token: number, fileId: string): Promise<string | null>;
  /** Insere uma linha numa tabela da organização como o agente da execução (spec 151). */
  tableInsert(
    runId: string,
    token: number,
    table: string,
    values: Readonly<Record<string, unknown>>,
  ): Promise<TableInsertResult>;
  /** Pede a assinatura de uma pessoa para uma chamada sem desfazer: grava o pedido, para a execução e solta o aluguel (spec 111). */
  /** `conduct`: a regra da empresa que pediu a aprovação (spec 073). */
  requestApproval(runId: string, token: number, call: ToolCall, conduct?: ConductFinding | null): Promise<string>;
  finish(
    runId: string,
    token: number,
    outcome: {
      status: "completed" | "failed" | "canceled" | "escalated";
      output: string | null;
      error: string | null;
      escalation?: Escalation;
      closing?: Closing;
      evidence?: Evidence | null;
    },
  ): Promise<void>;
}

export class LeaseLost extends Error {
  constructor() {
    super("aluguel da execução perdido");
  }
}

export interface AgentRecord {
  readonly id: string;
  readonly name: string;
  readonly instructions: string;
  readonly model: string;
  /** Quantas execuções do agente rodam ao mesmo tempo (spec 152). */
  readonly maxConcurrency: number;
  /** Membro do diretório (tipo agente) que representa o agente nos times (spec 134). */
  readonly memberId: string | null;
  /** Área do time base (spec 119): define a forma e a cor do agente. */
  readonly area: AgentArea;
  /** Orçamento próprio por tarefa (spec 147); `null` segue o padrão do workspace. */
  readonly runBudgetMicros: number | null;
  /** Tipo de trabalho para a curadoria de modelos (spec 131); `null` = o típico da área. */
  readonly work: WorkKind | null;
  readonly autonomy: Autonomy;
  /** Dois revisores também nas entregas (spec 132). Ações sem desfazer são sempre revisadas. */
  readonly reviewDeliveries: boolean;
  /** Parado por uma pessoa (spec 116): não começa nada até alguém retomar. */
  readonly pausedAt: Date | null;
  readonly createdAt: Date;
}

export type RunStatus = "queued" | "running" | "awaiting_approval" | "completed" | "failed" | "canceled" | "escalated";

/** Pedido de aprovação de uma ação sem desfazer (spec 111). */
export interface ApprovalRecord {
  readonly id: string;
  readonly runId: string;
  readonly callId: string;
  readonly tool: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly status: "pending" | "approved" | "refused";
  readonly requestedAt: Date;
  readonly decidedBy: string | null;
  readonly decidedAt: Date | null;
  /** Os pareceres sobre a ação (spec 132); `null` em pedidos anteriores à revisão. */
  readonly review: CrossReview | null;
  /** A regra da empresa que pediu a aprovação (spec 073). */
  readonly conduct: ConductFinding | null;
}

export interface RunRecord {
  readonly id: string;
  readonly agentId: string;
  readonly input: string;
  readonly status: RunStatus;
  readonly output: string | null;
  readonly error: string | null;
  readonly claims: number;
  readonly budgetMicros: number | null;
  readonly spentMicros: number;
  readonly escalation: Escalation | null;
  readonly doneWhen: DoneWhen | null;
  readonly closing: Closing | null;
  readonly evidence: Evidence | null;
  /** Revisão cruzada da entrega (spec 132); `null` quando ela não passou por revisão. */
  readonly review: CrossReview | null;
  readonly conversationId: string | null;
  readonly parentRunId: string | null;
  readonly requesterChain: readonly ChainLink[];
  /** Rotina da agenda que gerou a execução (spec 141). */
  readonly routineId: string | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
}

export interface RunDetail extends RunRecord {
  readonly events: readonly {
    readonly seq: number;
    readonly kind: string;
    readonly data: unknown;
    readonly at: Date;
  }[];
}

/** As 18 áreas do time base e os 3 transversais (doc 26, specs 119 e 102). */
export const AGENT_AREAS = [
  "chefe",
  "atendimento",
  "vendas",
  "comercial",
  "financas",
  "inteligencia",
  "marketing",
  "logistica",
  "rh",
  "juridico",
  "ti",
  "compras",
  "administrativo",
  "sucesso",
  "producao",
  "contabil",
  "projetos",
  "qualidade",
  "assistente",
  "tarefas",
  "comunicacoes",
] as const;
export type AgentArea = (typeof AGENT_AREAS)[number];
export const isAgentArea = (value: string): value is AgentArea => (AGENT_AREAS as readonly string[]).includes(value);

export type { EnvironmentName };

/** Conversa com um agente (spec 152): cada mensagem enviada vira um turno; o modo padrão decide entre direcionar e enfileirar. */
export interface ConversationRecord {
  readonly id: string;
  readonly agentId: string;
  readonly title: string;
  readonly delivery: "queue" | "steer";
  readonly createdBy: string;
  readonly createdAt: Date;
  /** Pessoa que assumiu a conversa (spec 015); `null` com o agente. */
  readonly handledBy: string | null;
  readonly handledSince: Date | null;
}

/** Linha do inbox (spec 015): a conversa, o último turno e quantas mensagens esperam a pessoa. */
export interface InboxItem {
  readonly conversation: ConversationRecord;
  readonly lastRun: RunRecord | null;
  readonly waiting: number;
  readonly lastActivityAt: Date;
}

/** Mensagem na fila da conversa. */
export interface QueuedMessageRecord {
  readonly id: string;
  readonly conversationId: string;
  readonly body: string;
  readonly position: number;
  readonly kind: "inbound" | "reply";
  readonly status: "queued" | "steer_pending" | "steered" | "started" | "removed" | "held" | "sent";
  readonly runId: string | null;
  readonly createdBy: string;
  readonly createdAt: Date;
}
