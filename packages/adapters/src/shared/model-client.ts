import type { Effort, ModelAnswer, ModelMessage, ToolSpec } from "@wwa/core";

/** O que cada fornecedor de modelo sabe fazer com uma chave (spec 131). Tudo em nomes dele; o id do catálogo fica no gateway. */
export interface ModelClient {
  /** Modelos que a chave lista; `null` quando o fornecedor não tem essa lista. */
  list(): Promise<string[] | null>;
  complete(input: CompleteInput): Promise<ModelAnswer>;
}
export interface CompleteInput {
  readonly slug: string;
  readonly messages: readonly ModelMessage[];
  readonly tools: readonly ToolSpec[];
  readonly effort: Effort | null;
  /** Id do catálogo: só o conteúdo original (`replay`) do mesmo modelo volta para ele. */
  readonly model: string;
  readonly signal?: AbortSignal | undefined;
  /** Teto da resposta; sem ele, o padrão do provedor. */
  readonly maxTokens?: number;
}

export type ModelFailureReason =
  | "refused_key"
  | "no_balance"
  | "limit"
  | "unreachable"
  | "invalid"
  | "declined"
  | "cut";

const MESSAGES: Readonly<Record<ModelFailureReason, string>> = {
  refused_key: "O fornecedor do modelo recusou a chave. Confira a chave em Modelos.",
  no_balance: "A conta no fornecedor do modelo está sem saldo.",
  limit: "O fornecedor do modelo atingiu o limite de uso da chave. Tente de novo em alguns minutos.",
  unreachable: "O fornecedor do modelo não respondeu. Tente de novo em alguns minutos.",
  invalid: "O fornecedor do modelo não aceitou este pedido.",
  declined: "O modelo recusou este pedido pelas regras de uso do fornecedor.",
  cut: "A resposta passou do tamanho máximo antes de terminar.",
};

/** Falha com texto nosso: a mensagem do fornecedor pode trazer parte da chave ou do pedido e nunca sai daqui. */
export class ModelFailure extends Error {
  readonly reason: ModelFailureReason;
  constructor(reason: ModelFailureReason) {
    super(MESSAGES[reason]);
    this.name = "ModelFailure";
    this.reason = reason;
  }
}

/** Traduz o erro do SDK (que tem `status` quando houve resposta) para a falha do produto. Cancelamento passa como veio. */
export function toModelFailure(error: unknown, signal?: AbortSignal): unknown {
  if (error instanceof ModelFailure) return error;
  if (signal?.aborted === true) return signal.reason ?? error;
  const status = (error as { status?: unknown }).status;
  if (typeof status !== "number") return new ModelFailure("unreachable");
  if (status === 401 || status === 403) return new ModelFailure("refused_key");
  if (status === 402) return new ModelFailure("no_balance");
  if (status === 429) return new ModelFailure("limit");
  return new ModelFailure(status >= 500 ? "unreachable" : "invalid");
}

/** Argumentos que o modelo escreveu como texto; fora de um objeto JSON, a resposta não serve para rodar ferramenta. */
export function parseArguments(text: string): Record<string, unknown> {
  if (text.trim() === "") return {};
  try {
    const value: unknown = JSON.parse(text);
    if (value !== null && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    // cai na falha abaixo
  }
  throw new ModelFailure("cut");
}

/** Conteúdo original do turno, só quando é do mesmo modelo. */
export const replayFor = (message: ModelMessage, model: string): unknown =>
  message.role === "assistant" && message.replay?.model === model ? message.replay.content : undefined;

/** Pedido recusado por formato (400): o conteúdo original pode não valer mais, então vale tentar uma vez sem ele. */
export const isBadRequest = (error: unknown) => {
  const status = (error as { status?: unknown }).status;
  return status === 400 || status === 422;
};

export const CUT_NOTE = "\n\n[resposta cortada pelo tamanho máximo]";
