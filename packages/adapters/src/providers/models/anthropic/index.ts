import Anthropic from "@anthropic-ai/sdk";
import type { ModelAnswer, ModelMessage } from "@wwa/core";
import {
  type CompleteInput,
  CUT_NOTE,
  isBadRequest,
  type ModelClient,
  ModelFailure,
  replayFor,
  toModelFailure,
} from "../../../shared/model-client.ts";

const BASE_URL = "https://api.anthropic.com";
const MAX_TOKENS = 32_000;
/** Recusa por segurança: o próprio fornecedor refaz com outro modelo dele, na mesma chamada. O modelo leve não aceita. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

type Param = Anthropic.Beta.BetaMessageParam;

function toParams(messages: readonly ModelMessage[], model: string, useReplay: boolean) {
  const system = messages.flatMap((m) => (m.role === "system" ? [m.content] : [])).join("\n\n");
  const out: Param[] = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    if (message.role === "tool") {
      const block = { type: "tool_result" as const, tool_use_id: message.callId, content: message.content };
      // Os resultados do mesmo turno vão juntos numa mensagem só.
      const last = out.at(-1);
      if (last?.role === "user" && Array.isArray(last.content) && last.content.every((b) => b.type === "tool_result"))
        last.content.push(block);
      else out.push({ role: "user", content: [block] });
      continue;
    }
    if (message.role === "user") {
      if (message.content !== "") out.push({ role: "user", content: message.content });
      continue;
    }
    const replay = useReplay ? replayFor(message, model) : undefined;
    if (Array.isArray(replay)) {
      out.push({ role: "assistant", content: replay as Anthropic.Beta.BetaContentBlockParam[] });
      continue;
    }
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...(message.content === "" ? [] : [{ type: "text" as const, text: message.content }]),
      ...(message.calls ?? []).map((c) => ({
        type: "tool_use" as const,
        id: c.id,
        name: c.name,
        input: { ...c.arguments },
      })),
    ];
    if (content.length > 0) out.push({ role: "assistant", content });
  }
  // A conversa começa por quem pede; no handoff a primeira fala guardada pode ser da empresa.
  if (out[0]?.role === "assistant") out.unshift({ role: "user", content: "(conversa em andamento)" });
  return { system, messages: out };
}

function toAnswer(response: Anthropic.Beta.BetaMessage): ModelAnswer | "retry" {
  // Motivo novo que os tipos desta versão do SDK ainda não têm.
  const stop: string | null = response.stop_reason;
  if (stop === "schema_enforcement_failed") return "retry";
  if (stop === "refusal") throw new ModelFailure("declined");
  if (stop === "model_context_window_exceeded") throw new ModelFailure("cut");
  const text = response.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("")
    .trim();
  const calls = response.content.flatMap((b) =>
    b.type === "tool_use" ? [{ id: b.id, name: b.name, arguments: b.input as Record<string, unknown> }] : [],
  );
  const { usage } = response;
  const base = {
    model: response.model,
    replay: response.content,
    usage: {
      // Sempre para mais: a leitura do cache custa menos que isso, e a gravação custa um quarto a mais.
      inputTokens:
        usage.input_tokens +
        (usage.cache_read_input_tokens ?? 0) +
        Math.ceil((usage.cache_creation_input_tokens ?? 0) * 1.25),
      outputTokens: usage.output_tokens,
    },
  };
  // Só roda ferramenta quando o turno terminou pedindo ferramenta: chamada cortada no meio pode ter argumento incompleto.
  if (stop === "tool_use" && calls.length > 0) return { ...base, turn: { type: "tools", text, calls } };
  if (stop === "max_tokens") {
    if (text === "" || calls.length > 0) throw new ModelFailure("cut");
    return { ...base, turn: { type: "final", text: text + CUT_NOTE } };
  }
  return { ...base, turn: { type: "final", text } };
}

/** Modelos Claude pelo SDK oficial (MIT), com resposta em fluxo. O endereço é fixo: nada do ambiente troca o destino. */
export function createAnthropicClient(options: { key: string; fetch?: typeof fetch }): ModelClient {
  const client = new Anthropic({
    apiKey: options.key,
    authToken: null,
    baseURL: BASE_URL,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });

  async function send(input: CompleteInput, useReplay: boolean) {
    const { system, messages } = toParams(input.messages, input.model, useReplay);
    const stream = client.beta.messages.stream(
      {
        model: input.slug,
        max_tokens: input.maxTokens ?? MAX_TOKENS,
        messages,
        cache_control: { type: "ephemeral" },
        ...(system === "" ? {} : { system }),
        ...(input.effort === null ? {} : { output_config: { effort: input.effort } }),
        ...(input.tools.length === 0
          ? {}
          : {
              tools: input.tools.map((t) => ({
                name: t.name,
                description: t.description,
                input_schema: { ...t.parameters, type: "object" as const },
              })),
            }),
        ...(input.slug.startsWith("claude-haiku") ? {} : { betas: [FALLBACK_BETA], fallbacks: "default" as const }),
      },
      { signal: input.signal },
    );
    return toAnswer(await stream.finalMessage());
  }

  return {
    async list() {
      try {
        const ids: string[] = [];
        for await (const model of client.models.list({ limit: 100 }, { maxRetries: 0, timeout: 15_000 }))
          ids.push(model.id);
        return ids;
      } catch (error) {
        throw toModelFailure(error);
      }
    },
    async complete(input) {
      const hasReplay = input.messages.some((m) => replayFor(m, input.model) !== undefined);
      try {
        let answer: ModelAnswer | "retry";
        try {
          answer = await send(input, true);
        } catch (error) {
          if (!hasReplay || !isBadRequest(error)) throw error;
          answer = await send(input, false);
        }
        if (answer === "retry") answer = await send(input, true);
        if (answer === "retry") throw new ModelFailure("invalid");
        return answer;
      } catch (error) {
        throw toModelFailure(error, input.signal);
      }
    },
  };
}
