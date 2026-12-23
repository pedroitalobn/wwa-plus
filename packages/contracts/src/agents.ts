import { oc } from "@orpc/contract";
import { z } from "zod";
import { conductFinding } from "./conduct.ts";

/** Agentes do workspace e ambiente selecionados (spec 010). Criar exige `agents.manage`; listar e executar, `agents.run`. */
/** As 18 áreas do time base (spec 119): definem a forma e a cor do agente. */
export const agentArea = z.enum([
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
]);
export type AgentArea = z.infer<typeof agentArea>;

/** Tipo de trabalho: o que a curadoria usa para achar o modelo certo (spec 131). */
export const workKind = z.enum(["service", "sales", "content", "analysis", "documents", "code", "operations"]);
export type WorkKind = z.infer<typeof workKind>;
/** Autonomia (spec 138): só consulta; pergunta antes de qualquer mudança; faz sozinho o que dá para desfazer. */
export const autonomy = z.enum(["read_only", "ask", "undoable"]);
export type Autonomy = z.infer<typeof autonomy>;

export const agent = z.object({
  id: z.uuid(),
  /** Membro do diretório que representa o agente no organograma (spec 134). */
  memberId: z.uuid().nullable(),
  name: z.string(),
  instructions: z.string(),
  /** `fornecedor/modelo` ou `team/default`, `team/economy`, `team/balanced`, `team/quality`. */
  model: z.string(),
  area: agentArea,
  /** `null` segue o trabalho típico da área. */
  work: workKind.nullable(),
  autonomy,
  /** Dois revisores também nas entregas (spec 132). Ações sem desfazer são sempre revisadas. */
  reviewDeliveries: z.boolean(),
  /** Orçamento próprio por tarefa em dólar (spec 147); `null` segue o padrão do workspace. */
  runBudgetUsd: z.number().nullable(),
  /** Parado por uma pessoa (spec 116): não começa nada até alguém retomar. */
  pausedAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});

export const runStatus = z.enum([
  "queued",
  "running",
  "awaiting_approval",
  "completed",
  "failed",
  "canceled",
  "escalated",
]);

/** Por que a execução parou e precisa da pessoa (spec 043). Valores em micro-dólares. */
/** "Concluído quando" (spec 110): o resultado de uma ferramenta contém um texto. */
export const doneWhen = z.object({ tool: z.string().min(1).max(120), contains: z.string().trim().min(1).max(200) });
/** Fechamento: ENTREGUE (com evidência), PRECISA CONFERIR, BLOQUEADO. */
export const runClosing = z.enum(["delivered", "needs_review", "blocked"]);
export const runEvidence = z.object({ tool: z.string(), callId: z.string(), output: z.string() });

export const runEscalation = z.discriminatedUnion("reason", [
  z.object({ reason: z.literal("budget"), spentMicros: z.number().int(), budgetMicros: z.number().int() }),
  z.object({
    reason: z.literal("verification_failed"),
    expected: z.string(),
    seen: z.string(),
    attempts: z.number().int(),
  }),
  z.object({
    reason: z.literal("repeated_result"),
    tool: z.string(),
    arguments: z.record(z.string(), z.unknown()),
    result: z.string(),
    attempts: z.number().int(),
  }),
  /** Insistiu em algo que uma regra da empresa barra (spec 073). */
  z.object({ reason: z.literal("conduct"), rule: z.string(), seen: z.string(), attempts: z.number().int() }),
]);

/** Revisão cruzada (spec 132): dois modelos de fornecedores diferentes, cada um sem ver o outro. Ninguém desempata. */
export const crossReview = z.object({
  /** `incomplete`: um revisor não respondeu. `unavailable`: não houve revisão, e `why` diz por quê. */
  outcome: z.enum(["approved", "split", "flagged", "incomplete", "unavailable"]),
  why: z.enum(["vendors", "budget"]).nullable(),
  opinions: z.array(
    z.object({
      vendor: z.string(),
      model: z.string(),
      verdict: z.enum(["approve", "problem", "failed"]),
      findings: z.array(z.string()),
    }),
  ),
});
export type CrossReview = z.infer<typeof crossReview>;

export const agentRun = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  input: z.string(),
  status: runStatus,
  output: z.string().nullable(),
  error: z.string().nullable(),
  /** Quantas vezes um trabalhador pegou a execução (mais de 1 = retomada depois de uma queda). */
  claims: z.number().int(),
  /** Teto de gasto e gasto estimado, em micro-dólares (spec 043). */
  budgetMicros: z.number().int().nullable(),
  spentMicros: z.number().int(),
  escalation: runEscalation.nullable(),
  doneWhen: doneWhen.nullable(),
  closing: runClosing.nullable(),
  evidence: runEvidence.nullable(),
  /** Revisão da entrega; `null` quando ela não passou por revisão. */
  review: crossReview.nullable(),
  /** Conversa (spec 152), execução mãe na delegação e a cadeia de quem pediu (a primeira é a pessoa que começou). */
  conversationId: z.uuid().nullable(),
  parentRunId: z.uuid().nullable(),
  requesterChain: z.array(z.object({ kind: z.enum(["person", "agent"]), id: z.uuid() })),
  /** Rotina da agenda que gerou a execução (spec 141). */
  routineId: z.uuid().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const agentRunEvent = z.object({
  seq: z.number().int(),
  kind: z.string(),
  data: z.unknown(),
  at: z.iso.datetime({ offset: true }),
  /** Só em eventos `receipt`: a assinatura confere com a chave pública da plataforma (spec 111); `null` nos demais. */
  verified: z.boolean().nullable(),
});

/** Pedido de aprovação de uma ação sem desfazer (spec 111). */
export const runApproval = z.object({
  id: z.uuid(),
  runId: z.uuid(),
  callId: z.string(),
  tool: z.string(),
  arguments: z.record(z.string(), z.unknown()),
  requestedAt: z.iso.datetime({ offset: true }),
  /** Os pareceres sobre a ação; `null` em pedidos anteriores à revisão. */
  review: crossReview.nullable(),
  /** A regra da empresa que pediu a aprovação (spec 073). */
  conduct: conductFinding.nullable(),
});
export type RunApproval = z.infer<typeof runApproval>;

/** Listar exige `agents.run`; decidir, `agents.manage`. */
export const approvalsContract = {
  list: oc.output(z.array(runApproval)),
  decide: oc
    .input(z.object({ id: z.string(), decision: z.enum(["approved", "refused"]) }))
    .output(z.object({ id: z.string(), decision: z.enum(["approved", "refused"]) })),
};

export type Agent = z.infer<typeof agent>;
export type AgentRun = z.infer<typeof agentRun>;
export type AgentRunEvent = z.infer<typeof agentRunEvent>;
export type RunEscalation = z.infer<typeof runEscalation>;

export const agentsContract = {
  list: oc.output(
    z.object({
      agents: z.array(agent),
      /** Escolhas de modelo aceitas ao criar: os times e os modelos exatos do catálogo. */
      models: z.array(z.string()),
      /** Apps do workspace que cada agente pode usar (spec 138). */
      connections: z.array(z.object({ agentId: z.uuid(), connectionId: z.uuid() })),
      /** Ferramentas do harness e o preço de desfazer de cada uma (spec 111), para o critério de conclusão (spec 110). */
      tools: z.array(z.object({ name: z.string(), undo: z.enum(["one_click", "cleanup", "none"]) })),
    }),
  ),
  create: oc
    .input(
      z.object({
        name: z.string().trim().min(1).max(80),
        instructions: z.string().max(20000),
        /** Sem escolha, o agente segue o time padrão do workspace. */
        model: z.string().min(3).max(120).optional(),
        area: agentArea.nullable().optional(),
        work: workKind.nullable().optional(),
        autonomy: autonomy.optional(),
        connectionIds: z.array(z.uuid()).max(50).optional(),
      }),
    )
    .output(agent),
  /** Vale a partir da próxima execução. */
  /** Liga a revisão cruzada das entregas do agente (spec 132). */
  /** Função e responsável no organograma (spec 133); muda só o que veio. Exige `agents.manage`. */
  setProfile: oc
    .input(
      z
        .object({
          agentId: z.string(),
          title: z.string().trim().max(120).nullable().optional(),
          responsibleUserId: z.uuid().optional(),
        })
        .refine((v) => v.title !== undefined || v.responsibleUserId !== undefined, { message: "nada para alterar" }),
    )
    .output(z.object({ agentId: z.uuid() })),
  setReview: oc.input(z.object({ agentId: z.string(), reviewDeliveries: z.boolean() })).output(agent),
  setModel: oc.input(z.object({ agentId: z.string(), model: z.string().min(3).max(120) })).output(agent),
  /** Define a lista inteira de apps do agente; só conexões do workspace. */
  setConnections: oc
    .input(z.object({ agentId: z.string(), connectionIds: z.array(z.uuid()).max(50) }))
    .output(z.object({ agentId: z.string(), connectionIds: z.array(z.string()) })),
};

export const runsContract = {
  list: oc.output(z.array(agentRun)),
  start: oc
    .input(
      z.object({
        agentId: z.string(),
        input: z.string().trim().min(1).max(20000),
        /** Teto de gasto em dólares (opcional): a execução para e escala ao alcançá-lo. */
        budgetUsd: z.number().positive().max(1000).nullable().optional(),
        /** "Concluído quando": sem ele, a execução fecha PRECISA CONFERIR. */
        doneWhen: doneWhen.nullable().optional(),
      }),
    )
    .output(agentRun),
  get: oc.input(z.object({ id: z.string() })).output(agentRun.extend({ events: z.array(agentRunEvent) })),
  cancel: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
  /** As partes em que o Chefe dividiu a execução (spec 102), na ordem; vazio se ele não dividiu. */
  parts: oc.input(z.object({ id: z.string() })).output(z.array(agentRun)),
};

/** Conversas com agentes e fila de mensagens (spec 152). Tudo exige `agents.run`. */
export const delivery = z.enum(["queue", "steer"]);
export const conversation = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  title: z.string(),
  delivery,
  createdBy: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  /** Pessoa que assumiu a conversa (spec 015); `null` com o agente. */
  handledBy: z.uuid().nullable(),
  handledSince: z.iso.datetime({ offset: true }).nullable(),
});
/** Mensagem que ficou com a pessoa (`inbound`) ou resposta dela (`reply`), no handoff (spec 015). */
export const exchange = z.object({
  id: z.uuid(),
  kind: z.enum(["inbound", "reply"]),
  body: z.string(),
  createdBy: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Exchange = z.infer<typeof exchange>;
export const queuedMessage = z.object({
  id: z.uuid(),
  body: z.string(),
  position: z.number().int(),
  status: z.enum(["queued", "steer_pending"]),
  createdBy: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
});
/** Começou um turno, foi direcionada ao turno em andamento ou entrou na fila; `reason` diz por que não deu para direcionar. */
export const sendOutcome = z.object({
  outcome: z.enum(["started", "steered", "queued", "held"]),
  runId: z.uuid().nullable(),
  messageId: z.uuid().nullable(),
  reason: z.enum(["not_running", "awaiting_approval"]).nullable(),
});
export type Conversation = z.infer<typeof conversation>;
export type QueuedMessage = z.infer<typeof queuedMessage>;
export type SendOutcome = z.infer<typeof sendOutcome>;

const idInput = z.object({ id: z.string() });
export const conversationsContract = {
  list: oc.input(z.object({ agentId: z.string().nullable().optional() })).output(z.array(conversation)),
  create: oc
    .input(z.object({ agentId: z.string(), title: z.string().trim().min(1).max(120), delivery }))
    .output(conversation),
  get: oc
    .input(idInput)
    .output(
      z.object({ conversation, runs: z.array(agentRun), queue: z.array(queuedMessage), exchanges: z.array(exchange) }),
    ),
  send: oc
    .input(
      z.object({
        conversationId: z.string(),
        body: z.string().trim().min(1).max(20000),
        mode: delivery.nullable().optional(),
      }),
    )
    .output(sendOutcome),
  editMessage: oc
    .input(z.object({ id: z.string(), body: z.string().trim().min(1).max(20000) }))
    .output(z.object({ id: z.string() })),
  moveMessage: oc
    .input(z.object({ id: z.string(), direction: z.enum(["up", "down"]) }))
    .output(z.object({ id: z.string() })),
  removeMessage: oc.input(idInput).output(z.object({ id: z.string() })),
  sendNow: oc.input(idInput).output(sendOutcome),
};

/** Inbox e handoff (spec 015). Tudo exige `agents.run`; só quem assumiu responde e devolve. */
export const inboxItem = z.object({
  conversation,
  lastRun: agentRun.nullable(),
  /** Mensagens esperando: com a pessoa (conversa assumida) ou na fila. */
  waiting: z.number().int(),
  lastActivityAt: z.iso.datetime({ offset: true }),
});
export type InboxItem = z.infer<typeof inboxItem>;
export const inboxContract = {
  list: oc.output(z.array(inboxItem)),
  take: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
  reply: oc
    .input(z.object({ conversationId: z.string(), body: z.string().trim().min(1).max(20000) }))
    .output(z.object({ id: z.string() })),
  release: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string(), runId: z.string().nullable() })),
};
