import { type AnyContractProcedure, oc } from "@orpc/contract";
import { z } from "zod";

/** Clientes MCP que operam o WWA+ (spec 116): consentimento, conexões, ações que esperam uma pessoa e parada de emergência. */
export const clientAccess = z.enum(["read", "operate", "manage"]);
export type ClientAccess = z.infer<typeof clientAccess>;
export const toolset = z.enum(["guide", "agents", "tasks", "inbox", "emergency", "knowledge", "connections", "usage"]);
export type Toolset = z.infer<typeof toolset>;

const instant = z.iso.datetime({ offset: true });
/** O pedido vem do navegador (`requestId`) ou do código que o terminal mostrou (`code`). */
const grantKey = { requestId: z.string().max(80).optional(), code: z.string().max(20).optional() };

export const clientConnection = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(["oauth", "pairing"]),
  access: clientAccess,
  toolsets: z.array(toolset),
  allowCleanup: z.boolean(),
  createdBy: z.uuid(),
  createdAt: instant,
  lastUsedAt: instant.nullable(),
  revokedAt: instant.nullable(),
});
export type ClientConnection = z.infer<typeof clientConnection>;

export const clientRequest = z.object({
  id: z.uuid(),
  /** Quem pediu: o nome da conexão ou da chave de API. */
  client: z.string(),
  tool: z.string(),
  /** Partes da frase que a pessoa lê; a tela nunca mostra o JSON dos argumentos. */
  details: z.record(z.string(), z.string()),
  /** `approved` é aprovado sem confirmação de que rodou (queda no meio); não roda de novo sozinho. */
  status: z.enum(["pending", "approved", "refused", "done", "failed", "expired"]),
  createdAt: instant,
  decidedAt: instant.nullable(),
});
export type ClientRequest = z.infer<typeof clientRequest>;

export const clientsContract = {
  /** O que a tela de consentimento mostra. Qualquer pessoa identificada; decidido, vencido ou inexistente é `NOT_FOUND`. */
  pending: oc.input(z.object(grantKey)).output(
    z.object({
      name: z.string(),
      kind: z.enum(["oauth", "pairing"]),
      /** Endereço que recebe a credencial (só origem), para a pessoa conferir; `null` no pareamento. */
      returnsTo: z.string().nullable(),
      expiresAt: instant,
    }),
  ),
  /** Aprova no workspace e ambiente do pedido, com `agents.run`; nível `manage` exige também `agents.manage`. */
  approve: oc
    .input(
      z.object({
        ...grantKey,
        access: clientAccess,
        toolsets: z.array(toolset).min(1).max(8),
        allowCleanup: z.boolean(),
        locale: z.enum(["pt-BR", "en", "es"]),
      }),
    )
    .output(z.object({ redirectTo: z.string().nullable() })),
  deny: oc.input(z.object(grantKey)).output(z.object({ redirectTo: z.string().nullable() })),
  list: oc.output(z.object({ url: z.string(), connections: z.array(clientConnection) })),
  /** A própria, com `agents.run`; a de outra pessoa, com `agents.manage`. */
  revoke: oc.input(z.object({ id: z.string() })).output(z.object({ id: z.string() })),
  requests: oc.output(z.array(clientRequest)),
  /** Exige `agents.manage` e a permissão da própria ferramenta. Aprovar roda a ação uma vez. */
  decide: oc
    .input(z.object({ id: z.string(), decision: z.enum(["approved", "refused"]) }))
    .output(z.object({ id: z.string(), status: z.enum(["refused", "done", "failed"]) })),
};

const target = z.object({
  agentId: z
    .string()
    .max(80)
    .nullable()
    .optional()
    .describe("Agent id. Leave it out to reach every agent in the workspace."),
});
export const emergencyContract = {
  status: oc.output(
    z.object({
      agents: z.array(
        z.object({ id: z.uuid(), name: z.string(), pausedAt: instant.nullable(), activeRuns: z.number().int() }),
      ),
    }),
  ),
  /** Para e cancela o que está em andamento. Exige `agents.run`: quem pode usar pode parar. */
  stop: oc.input(target).output(z.object({ agents: z.number().int(), runs: z.number().int() })),
  /** Exige `agents.manage`. */
  resume: oc.input(target).output(z.object({ agents: z.number().int() })),
};

/** Esquema JSON da entrada de um procedimento, para quem descreve ferramentas (spec 116). */
export function inputJsonSchema(procedure: AnyContractProcedure): Record<string, unknown> {
  const schema = procedure["~orpc"].inputSchema;
  if (!(schema instanceof z.ZodType)) return { type: "object", properties: {}, additionalProperties: false };
  return toJson(schema);
}

const waitSeconds = z
  .number()
  .int()
  .min(0)
  .max(50)
  .optional()
  .describe("How long to wait for the task to stop before answering. Default 25.");
/** Entrada das ferramentas que não espelham um procedimento da tela (tarefas, manual e acompanhamento). */
export const ownToolInputs = {
  wwa_guide: z.object({
    topic: z.enum(["overview", "agents", "tasks", "approvals", "emergency"]).optional(),
  }),
  connection_info: z.object({}),
  search_tools: z.object({ query: z.string().trim().min(1).max(200) }),
  tasks_run: z.object({
    agentId: z.string().max(80).describe("Agent id, from agents_list."),
    task: z.string().trim().min(1).max(20_000).describe("What the agent should do and when it is done."),
    waitSeconds,
  }),
  tasks_continue: z.object({
    taskId: z.string().max(80).describe("Id of the last task in the conversation."),
    message: z.string().trim().min(1).max(20_000),
    waitSeconds,
  }),
  tasks_get: z.object({ taskId: z.string().max(80), waitSeconds }),
  tasks_cancel: z.object({ taskId: z.string().max(80) }),
  request_status: z.object({ requestId: z.string().max(80) }),
};
export type OwnTool = keyof typeof ownToolInputs;

const toJson = (schema: z.ZodType): Record<string, unknown> => {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  return json;
};
export const ownToolJsonSchema = (name: OwnTool) => toJson(ownToolInputs[name]);

export type ToolInputCheck = { ok: true; data: Record<string, unknown> } | { ok: false; problems: string };
const checked = (schema: unknown, value: unknown): ToolInputCheck => {
  if (!(schema instanceof z.ZodType)) return { ok: true, data: {} };
  const r = schema.safeParse(value);
  if (r.success) return { ok: true, data: (r.data ?? {}) as Record<string, unknown> };
  return { ok: false, problems: r.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") };
};
/** Confere a entrada antes de rodar ou de guardar um pedido. */
export const checkProcedureInput = (procedure: AnyContractProcedure, value: unknown) =>
  checked(procedure["~orpc"].inputSchema, value);
export const checkOwnToolInput = (name: OwnTool, value: unknown) => checked(ownToolInputs[name], value);
