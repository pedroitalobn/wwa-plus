import type { ModelAnswer, ModelMessage } from "@wwa/core";
import OpenAI from "openai";
import type {
  Response,
  ResponseCreateParamsNonStreaming,
  ResponseInputItem,
} from "openai/resources/responses/responses";
import {
  type CompleteInput,
  CUT_NOTE,
  isBadRequest,
  type ModelClient,
  ModelFailure,
  parseArguments,
  replayFor,
  toModelFailure,
} from "../../../shared/model-client.ts";

const BASE_URL = "https://api.openai.com/v1";
const MAX_TOKENS = 32_000;

function toInput(messages: readonly ModelMessage[], model: string, useReplay: boolean): ResponseInputItem[] {
  return messages.flatMap((message): ResponseInputItem[] => {
    if (message.role === "system") return [];
    if (message.role === "tool")
      return [{ type: "function_call_output", call_id: message.callId, output: message.content }];
    if (message.role === "user") return [{ role: "user", content: message.content }];
    const replay = useReplay ? replayFor(message, model) : undefined;
    if (Array.isArray(replay)) return replay as ResponseInputItem[];
    return [
      ...(message.content === "" ? [] : [{ role: "assistant" as const, content: message.content }]),
      ...(message.calls ?? []).map((c) => ({
        type: "function_call" as const,
        call_id: c.id,
        name: c.name,
        arguments: JSON.stringify(c.arguments),
      })),
    ];
  });
}

function toAnswer(response: Response): ModelAnswer {
  if (response.status === "failed") throw new ModelFailure("unreachable");
  const parts = response.output.flatMap((item) => (item.type === "message" ? item.content : []));
  if (parts.some((p) => p.type === "refusal") || response.incomplete_details?.reason === "content_filter")
    throw new ModelFailure("declined");
  const text = parts
    .flatMap((p) => (p.type === "output_text" ? [p.text] : []))
    .join("")
    .trim();
  const wanted = response.output.flatMap((item) => (item.type === "function_call" ? [item] : []));
  const base = {
    model: response.model,
    replay: response.output,
    usage: { inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 },
  };
  if (response.status === "incomplete") {
    if (text === "" || wanted.length > 0) throw new ModelFailure("cut");
    return { ...base, turn: { type: "final", text: text + CUT_NOTE } };
  }
  if (wanted.length === 0) return { ...base, turn: { type: "final", text } };
  const calls = wanted.map((c) => ({ id: c.call_id, name: c.name, arguments: parseArguments(c.arguments) }));
  return { ...base, turn: { type: "tools", text, calls } };
}

/** Modelos GPT pela Responses API com o SDK oficial (Apache-2.0). Nada fica guardado no fornecedor: o raciocínio volta cifrado. */
export function createOpenAIClient(options: { key: string; fetch?: typeof fetch }): ModelClient {
  const client = new OpenAI({
    apiKey: options.key,
    baseURL: BASE_URL,
    organization: null,
    project: null,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });

  async function send(input: CompleteInput, useReplay: boolean) {
    const instructions = input.messages.flatMap((m) => (m.role === "system" ? [m.content] : [])).join("\n\n");
    const params: ResponseCreateParamsNonStreaming = {
      model: input.slug,
      input: toInput(input.messages, input.model, useReplay),
      max_output_tokens: input.maxTokens ?? MAX_TOKENS,
      store: false,
      include: ["reasoning.encrypted_content"],
      ...(instructions === "" ? {} : { instructions }),
      ...(input.effort === null ? {} : { reasoning: { effort: input.effort } }),
      ...(input.tools.length === 0
        ? {}
        : {
            tools: input.tools.map((t) => ({
              type: "function" as const,
              name: t.name,
              description: t.description,
              parameters: { ...t.parameters },
              strict: false,
            })),
          }),
    };
    return toAnswer(await client.responses.create(params, { signal: input.signal }));
  }

  return {
    async list() {
      try {
        const ids: string[] = [];
        for await (const model of client.models.list({ maxRetries: 0, timeout: 15_000 })) ids.push(model.id);
        return ids;
      } catch (error) {
        throw toModelFailure(error);
      }
    },
    async complete(input) {
      const hasReplay = input.messages.some((m) => replayFor(m, input.model) !== undefined);
      try {
        try {
          return await send(input, true);
        } catch (error) {
          if (!hasReplay || !isBadRequest(error)) throw error;
          return await send(input, false);
        }
      } catch (error) {
        throw toModelFailure(error, input.signal);
      }
    },
  };
}
