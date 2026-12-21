import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * API de tarefas no formato da Responses API (spec 107). `POST /v1/responses` responde JSON ou, com `stream: true`, eventos SSE; por isso
 * o atendimento fica em `apps/api/src/tasks.ts`, com estes esquemas. Campo que não é atendido é recusado, nunca ignorado.
 */
const text = z.string().max(20_000);
const inputPart = z.union([
  z.strictObject({ type: z.literal("input_text"), text }),
  z.strictObject({ type: z.literal("input_file"), file_id: z.string().max(80) }),
  z.strictObject({
    type: z.literal("input_file"),
    filename: z.string().min(1).max(200),
    /** `data:<tipo>;base64,<conteúdo>` de um arquivo de texto em UTF-8. */
    file_data: z.string().max(200_000),
  }),
]);
export const taskCreateInput = z.strictObject({
  input: z.union([
    text,
    z
      .array(
        z.strictObject({
          type: z.literal("message").optional(),
          role: z.literal("user"),
          content: z.union([text, z.array(inputPart).min(1).max(20)]),
        }),
      )
      .min(1)
      .max(20),
  ]),
  /** `agent_id` escolhe o agente; os outros pares são de quem chama e voltam na resposta. */
  metadata: z
    .record(z.string().min(1).max(64), z.string().max(512))
    .refine((m) => Object.keys(m).length <= 16, "at most 16 pairs")
    .optional(),
  previous_response_id: z.string().max(80).nullish(),
  stream: z.boolean().nullish(),
  background: z.boolean().nullish(),
  /** Aceito por compatibilidade: quem escolhe o modelo é a curadoria do agente, e a resposta diz qual foi usado. */
  model: z.string().max(200).optional(),
  store: z.literal(true).nullish(),
});
export type TaskCreateInput = z.infer<typeof taskCreateInput>;

const toolItem = { id: z.string(), server_label: z.literal("wwa"), name: z.string(), arguments: z.string() };
export const taskOutputItem = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("message"),
    id: z.string(),
    role: z.literal("assistant"),
    status: z.literal("completed"),
    content: z.array(z.object({ type: z.literal("output_text"), text: z.string(), annotations: z.array(z.unknown()) })),
  }),
  z.object({
    type: z.literal("mcp_call"),
    ...toolItem,
    status: z.enum(["in_progress", "completed", "failed", "incomplete"]),
    output: z.string().nullable(),
    error: z.string().nullable(),
  }),
  z.object({ type: z.literal("mcp_approval_request"), ...toolItem }),
]);

export const taskFile = z.object({
  id: z.string(),
  object: z.literal("file"),
  filename: z.string(),
  bytes: z.number().int(),
  mime_type: z.string(),
  created_at: z.number().int(),
});

export const taskResponse = z.object({
  id: z.string(),
  object: z.literal("response"),
  created_at: z.number().int(),
  completed_at: z.number().int().nullable(),
  status: z.enum(["queued", "in_progress", "completed", "failed", "cancelled", "incomplete"]),
  background: z.boolean(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  /** `approval_required`: uma pessoa precisa decidir no WWA+; `budget_reached` e `needs_person`: o agente parou e pediu ajuda. */
  incomplete_details: z.object({ reason: z.string() }).nullable(),
  instructions: z.null(),
  model: z.string(),
  output: z.array(taskOutputItem),
  parallel_tool_calls: z.literal(false),
  previous_response_id: z.string().nullable(),
  metadata: z.record(z.string(), z.string()),
  tool_choice: z.literal("auto"),
  tools: z.array(z.unknown()),
  usage: z
    .object({
      input_tokens: z.number().int(),
      input_tokens_details: z.object({ cached_tokens: z.number().int() }),
      output_tokens: z.number().int(),
      output_tokens_details: z.object({ reasoning_tokens: z.number().int() }),
      total_tokens: z.number().int(),
    })
    .nullable(),
  /** Arquivos que o agente salvou na tarefa. */
  files: z.array(taskFile),
  wwa: z.object({
    run_id: z.string(),
    agent_id: z.string(),
    conversation_id: z.string().nullable(),
    closing: z.string().nullable(),
    estimated_cost_usd: z.number(),
  }),
});
export type TaskResponseBody = z.infer<typeof taskResponse>;

const byId = z.object({ id: z.string() });
const tasks = ["Tarefas"];
export const tasksContract = {
  agents: {
    list: oc.route({ method: "GET", path: "/agents", summary: "Agentes que aceitam tarefas", tags: tasks }).output(
      z.object({
        object: z.literal("list"),
        data: z.array(
          z.object({
            id: z.string(),
            object: z.literal("agent"),
            name: z.string(),
            area: z.string(),
            model: z.string(),
            harness_id: z.literal("wwa"),
            created_at: z.number().int(),
          }),
        ),
      }),
    ),
  },
  harnesses: {
    list: oc
      .route({ method: "GET", path: "/harnesses", summary: "Harnesses que executam as tarefas", tags: tasks })
      .output(
        z.object({
          object: z.literal("list"),
          data: z.array(
            z.object({
              id: z.literal("wwa"),
              object: z.literal("harness"),
              name: z.string(),
              capabilities: z.object({
                streaming: z.boolean(),
                continuation: z.boolean(),
                cancellation: z.boolean(),
                file_input: z.boolean(),
                file_output: z.boolean(),
                idempotency: z.boolean(),
                human_approval: z.boolean(),
              }),
            }),
          ),
        }),
      ),
  },
  responses: {
    create: oc
      .route({
        method: "POST",
        path: "/responses",
        summary: "Mandar uma tarefa para um agente",
        description:
          "Com `stream: true` a resposta é `text/event-stream` no formato da Responses API e o último evento traz a resposta inteira. " +
          "Sem `stream`, espera o fim por até 90 segundos e devolve o estado em que estiver; com `background: true`, devolve na hora. " +
          "Aceita `Idempotency-Key`.",
        tags: tasks,
      })
      .input(taskCreateInput)
      .output(taskResponse),
    get: oc
      .route({
        method: "GET",
        path: "/responses/{id}",
        summary: "Ler ou acompanhar uma tarefa",
        description: "Com `stream=true`, reenvia os eventos depois de `starting_after` e segue até a tarefa parar.",
        tags: tasks,
      })
      .input(
        byId.extend({ stream: z.stringbool().optional(), starting_after: z.coerce.number().int().min(0).optional() }),
      )
      .output(taskResponse),
    cancel: oc
      .route({ method: "POST", path: "/responses/{id}/cancel", summary: "Cancelar uma tarefa", tags: tasks })
      .input(byId)
      .output(taskResponse),
  },
  files: {
    get: oc
      .route({ method: "GET", path: "/files/{id}", summary: "Dados de um arquivo", tags: tasks })
      .input(byId)
      .output(taskFile),
    content: oc
      .route({ method: "GET", path: "/files/{id}/content", summary: "Baixar um arquivo", tags: tasks })
      .input(byId)
      .output(z.string()),
  },
};
