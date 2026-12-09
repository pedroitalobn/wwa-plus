import type { PhoneCodeSender } from "@wwa/core";

/**
 * Código de entrada pelo WhatsApp oficial de um canal da Uniq (spec 164, docs/99 #23): integração só pela API pública da Uniq, sem
 * código dela (AGENTS.md). `POST {base}/v1/channels/{canal}/waba/messages` com a chave no cabeçalho `apikey` e a mensagem no formato da
 * Cloud API da Meta: fora da janela de 24 h só sai modelo aprovado, e o de AUTENTICAÇÃO leva o código duas vezes, no corpo e no botão de
 * copiar (`sub_type: "url"`, índice 0). Sem dependência: `fetch` do Node. Tenta de novo em 429 e 5xx (até 3 vezes); nunca registra o
 * código nem a chave.
 *
 * O modelo de autenticação só carrega o código: a mensagem sem código (aviso a quem tem 2FA) não tem como sair por ele e é descartada;
 * a verificação do código continua respondendo `TWO_FACTOR_USE_PASSWORD` para essa pessoa.
 */
export const UNIQ_API_URL = "https://api.uniq.chat";

export class UniqWhatsAppError extends Error {
  readonly status: number;
  /** Código da Uniq quando ela manda um (ex.: `country_restricted`). */
  readonly code: string | undefined;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "UniqWhatsAppError";
    this.status = status;
    this.code = code;
  }
}

/** Idioma do modelo: o aprovado que bate com o da pessoa (`pt-BR` → `pt_BR`, `en` → `en_US`), senão o primeiro da lista. */
export function pickTemplateLanguage(approved: readonly string[], locale: string | undefined): string {
  const [first] = approved;
  if (first === undefined)
    throw new Error("WWA_UNIQ_OTP_LANGUAGES vazio: informe ao menos um idioma aprovado (ex.: pt_BR)");
  const wanted = (locale ?? "").replace("-", "_").toLowerCase();
  if (wanted === "") return first;
  return (
    approved.find((code) => code.toLowerCase() === wanted) ??
    approved.find((code) => code.slice(0, 2).toLowerCase() === wanted.slice(0, 2)) ??
    first
  );
}

/** O objeto `template` de um modelo de autenticação com botão de copiar código. */
export function authenticationTemplate(name: string, language: string, code: string) {
  return {
    name,
    language: { code: language },
    components: [
      { type: "body", parameters: [{ type: "text", text: code }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
    ],
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createUniqWhatsAppSender(options: {
  apiKey: string;
  /** Canal de WhatsApp oficial (API da Meta) do workspace na Uniq. */
  channelId: string;
  /** Nome do modelo de autenticação aprovado pela Meta nesse canal. */
  template: string;
  /** Idiomas em que o modelo está aprovado, na ordem de preferência (padrão `pt_BR`). */
  languages?: readonly string[];
  /** Workspace da Uniq, quando a chave alcança mais de um. */
  workspaceId?: string;
  baseUrl?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  log?: (entry: { level: "info" | "warn"; msg: string; [key: string]: unknown }) => void;
}): PhoneCodeSender {
  for (const [name, value] of [
    ["WWA_UNIQ_API_KEY", options.apiKey],
    ["WWA_UNIQ_WHATSAPP_CHANNEL_ID", options.channelId],
    ["WWA_UNIQ_OTP_TEMPLATE", options.template],
  ] as const)
    if (value.trim() === "") throw new Error(`${name} vazio`);
  const languages = options.languages ?? ["pt_BR"];
  pickTemplateLanguage(languages, undefined);
  const url = `${(options.baseUrl ?? UNIQ_API_URL).replace(/\/+$/, "")}/v1/channels/${encodeURIComponent(options.channelId.trim())}/waba/messages`;
  const timeout = options.timeoutMs ?? 15_000;
  const retryDelay = options.retryDelayMs ?? 1000;
  return {
    async send(message) {
      if (message.code === undefined) {
        options.log?.({ level: "info", msg: "whatsapp: mensagem sem código não sai pelo modelo de autenticação" });
        return;
      }
      const body = JSON.stringify({
        to: message.to.replace(/^\+/, ""),
        type: "template",
        template: authenticationTemplate(
          options.template.trim(),
          pickTemplateLanguage(languages, message.locale),
          message.code,
        ),
      });
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "application/json",
        apikey: options.apiKey,
        ...(options.workspaceId ? { "x-workspace-id": options.workspaceId } : {}),
      };
      let last = new UniqWhatsAppError("sem tentativa", 0);
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await sleep(retryDelay * 2 ** (attempt - 1));
        let response: Response;
        try {
          response = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(timeout) });
        } catch (cause) {
          last = new UniqWhatsAppError(`Uniq fora do ar: ${cause instanceof Error ? cause.message : String(cause)}`, 0);
          continue;
        }
        if (response.ok) return;
        let parsed: { error?: unknown; code?: unknown } = {};
        try {
          parsed = (await response.json()) as typeof parsed;
        } catch {
          // Corpo que não é JSON: fica só o status.
        }
        const reason = typeof parsed.error === "string" ? parsed.error : `HTTP ${response.status}`;
        last = new UniqWhatsAppError(
          `Uniq recusou o código por WhatsApp: ${reason}`,
          response.status,
          typeof parsed.code === "string" ? parsed.code : undefined,
        );
        if (response.status !== 429 && response.status < 500) break;
      }
      options.log?.({ level: "warn", msg: "whatsapp: código não enviado", status: last.status, code: last.code });
      throw last;
    },
  };
}
