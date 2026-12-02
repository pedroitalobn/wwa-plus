import { randomBytes } from "node:crypto";
import type { EmailSender } from "@wwa/core";

/**
 * Envio de e-mail pela API HTTP da Maileroo (spec 003, docs/99 #12), versão 2: `POST {base}/emails` com JSON e a chave no cabeçalho
 * `X-API-Key`. A resposta traz `{ success, message, data: { reference_id } }`. Sem dependência: `fetch` do Node. Tenta de novo em 429 e
 * 5xx (até 3 tentativas); nunca registra o corpo, que pode ter links de uso único, nem a chave.
 */
export const MAILEROO_BASE_URL = "https://smtp.maileroo.com/api/v2";

export class MailerooError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "MailerooError";
    this.status = status;
  }
}

/** `WWA+ <nao-responda@wwa.plus>` → `{ address, display_name }`; só o endereço também serve. */
export function parseSender(from: string): { address: string; display_name?: string } {
  const match = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(from);
  if (match !== null) {
    const name = (match[1] ?? "").replace(/^"|"$/g, "").trim();
    const address = match[2] ?? "";
    return name === "" ? { address } : { address, display_name: name };
  }
  const address = from.trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(address))
    throw new Error("WWA_EMAIL_FROM inválido: use `Nome <endereço>` ou só o endereço");
  return { address };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createMailerooSender(options: {
  apiKey: string;
  from: string;
  baseUrl?: string;
  timeoutMs?: number;
  /** Desligado por padrão: e-mail de conta (confirmação, senha) não deve ter rastreio de abertura nem de clique. */
  tracking?: boolean;
  retryDelayMs?: number;
}): EmailSender {
  if (options.apiKey.trim() === "") throw new Error("WWA_MAILEROO_API_KEY vazia");
  const from = parseSender(options.from);
  const url = `${(options.baseUrl ?? MAILEROO_BASE_URL).replace(/\/+$/, "")}/emails`;
  const timeout = options.timeoutMs ?? 15_000;
  const retryDelay = options.retryDelayMs ?? 1000;
  return {
    async send(message) {
      const body = JSON.stringify({
        from,
        to: { address: message.to },
        subject: message.subject,
        plain: message.text,
        ...(message.html === undefined ? {} : { html: message.html }),
        tracking: options.tracking ?? false,
        // Identificador da Maileroo para acompanhar a entrega: 24 caracteres hexadecimais.
        reference_id: randomBytes(12).toString("hex"),
      });
      let last: Error = new MailerooError("sem tentativa", 0);
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await sleep(retryDelay * 2 ** (attempt - 1));
        let response: Response;
        try {
          response = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json", "x-api-key": options.apiKey },
            body,
            signal: AbortSignal.timeout(timeout),
          });
        } catch (cause) {
          last = new MailerooError(`Maileroo fora do ar: ${cause instanceof Error ? cause.message : String(cause)}`, 0);
          continue;
        }
        const text = await response.text();
        let parsed: { success?: unknown; message?: unknown } = {};
        try {
          parsed = JSON.parse(text) as typeof parsed;
        } catch {
          // resposta sem JSON: fica o status
        }
        const reason =
          typeof parsed.message === "string" && parsed.message !== "" ? parsed.message : `HTTP ${response.status}`;
        if (response.ok && parsed.success === true) return;
        last = new MailerooError(`Maileroo recusou o e-mail: ${reason.slice(0, 300)}`, response.status);
        if (!(response.status === 429 || response.status >= 500)) break;
      }
      throw last;
    },
  };
}
