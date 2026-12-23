import type { ModelAnswer, ModelMessage } from "@wwa/core";
import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
} from "openai/resources/chat/completions";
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

export interface CompatibleOptions {
  readonly key: string;
  readonly baseURL: string;
  /** Como o fornecedor recebe o esforço: campo do padrão ou o objeto `reasoning` do gateway. */
  readonly effort: "reasoning_effort" | "reasoning";
  /** Endereço que confere a chave, quando a lista de modelos é pública (gateway). */
  readonly keyPath?: string;
  readonly fetch?: typeof fetch;
}

function toMessages(messages: readonly ModelMessage[], model: string, useReplay: boolean) {
  return messages.map((message): ChatCompletionMessageParam => {
    if (message.role === "system") return { role: "system", content: message.content };
    if (message.role === "user") return { role: "user", content: message.content };
    if (message.role === "tool") return { role: "tool", tool_call_id: message.callId, content: message.content };
    // Volta a mensagem crua: vários fornecedores exigem o próprio campo de raciocínio na chamada seguinte.
    const replay = useReplay ? replayFor(message, model) : undefined;
    if (replay !== undefined) return replay as ChatCompletionMessageParam;
    return {
      role: "assistant",
      content: message.content,
      ...(message.calls === undefined || message.calls.length === 0
        ? {}
        : {
            tool_calls: message.calls.map((c) => ({
              id: c.id,
              type: "function" as const,
              function: { name: c.name, arguments: JSON.stringify(c.arguments) },
            })),
          }),
    };
  });
}

/** Alguns modelos abertos devolvem o raciocínio dentro do texto; ele não é resposta. */
const withoutThinking = (text: string) => text.replace(/^\s*<think>[\s\S]*?<\/think>/, "").trim();

function toAnswer(response: ChatCompletion): ModelAnswer {
  const choice = response.choices?.[0];
  if (choice === undefined) throw new ModelFailure("unreachable");
  const { message } = choice;
  if (choice.finish_reason === "content_filter" || (message.refusal ?? "") !== "") throw new ModelFailure("declined");
  const text = withoutThinking(message.content ?? "");
  const wanted = (message.tool_calls ?? []).flatMap((c) => (c.type === "function" ? [c] : []));
  const base = {
    model: response.model,
    replay: message,
    usage: { inputTokens: response.usage?.prompt_tokens ?? 0, outputTokens: response.usage?.completion_tokens ?? 0 },
  };
  if (choice.finish_reason === "length") {
    if (text === "" || wanted.length > 0) throw new ModelFailure("cut");
    return { ...base, turn: { type: "final", text: text + CUT_NOTE } };
  }
  if (wanted.length === 0) return { ...base, turn: { type: "final", text } };
  const calls = wanted.map((c) => ({
    id: c.id,
    name: c.function.name,
    arguments: parseArguments(c.function.arguments),
  }));
  return { ...base, turn: { type: "tools", text, calls } };
}

/** Fornecedores que falam o formato Chat Completions, pelo mesmo SDK (Apache-2.0) com o endereço oficial de cada um. */
export function createCompatibleClient(options: CompatibleOptions): ModelClient {
  const client = new OpenAI({
    apiKey: options.key,
    baseURL: options.baseURL,
    organization: null,
    project: null,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });

  async function send(input: CompleteInput, extras: boolean) {
    const params = {
      model: input.slug,
      messages: toMessages(input.messages, input.model, extras),
      ...(input.maxTokens === undefined ? {} : { max_tokens: input.maxTokens }),
      ...(input.effort === null || !extras
        ? {}
        : options.effort === "reasoning"
          ? { reasoning: { effort: input.effort } }
          : { reasoning_effort: input.effort }),
      ...(input.tools.length === 0
        ? {}
        : {
            tools: input.tools.map((t) => ({
              type: "function" as const,
              function: { name: t.name, description: t.description, parameters: { ...t.parameters } },
            })),
          }),
    } as ChatCompletionCreateParamsNonStreaming;
    return toAnswer(await client.chat.completions.create(params, { signal: input.signal }));
  }

  return {
    async list() {
      const request = { maxRetries: 0, timeout: 15_000 };
      try {
        if (options.keyPath !== undefined) await client.get(options.keyPath, request);
        const ids: string[] = [];
        for await (const model of client.models.list(request)) ids.push(model.id);
        return ids;
      } catch (error) {
        const status = (error as { status?: unknown }).status;
        // Sem lista de modelos: quem chama confere com um pedido mínimo.
        if (status === 404 || status === 405) return null;
        // Há fornecedor que responde 400 para chave inválida.
        if (status === 400) throw new ModelFailure("refused_key");
        throw toModelFailure(error);
      }
    },
    async complete(input) {
      const extras = input.effort !== null || input.messages.some((m) => replayFor(m, input.model) !== undefined);
      try {
        try {
          return await send(input, true);
        } catch (error) {
          if (!extras || !isBadRequest(error)) throw error;
          return await send(input, false);
        }
      } catch (error) {
        throw toModelFailure(error, input.signal);
      }
    },
  };
}
