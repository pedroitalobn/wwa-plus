import type { EmailSender } from "@wwa/core";
import { createTransport } from "nodemailer";

/**
 * Envio de e-mail por SMTP (spec 003, docs/99 #12): serve para Resend, Amazon SES, Postmark ou servidor próprio, sem amarrar o produto a um
 * fornecedor. `url` no formato `smtp://usuário:senha@host:587` (STARTTLS) ou `smtps://...:465` (TLS direto); `from` é o remetente
 * (`WWA+ <nao-responda@dominio>`). Nunca registra o corpo, que pode ter links de uso único.
 */
export function createSmtpSender(options: { url: string; from: string; timeoutMs?: number }): EmailSender {
  const timeout = options.timeoutMs ?? 15_000;
  const url = new URL(options.url);
  if (url.protocol !== "smtp:" && url.protocol !== "smtps:")
    throw new Error("WWA_SMTP_URL precisa começar com smtp:// ou smtps://");
  const secure = url.protocol === "smtps:";
  const user = decodeURIComponent(url.username);
  const transport = createTransport({
    host: url.hostname,
    port: Number(url.port || (secure ? 465 : 587)),
    secure,
    // `?ignoreTLS=true` só para servidor local de teste; o normal é exigir STARTTLS na 587.
    ignoreTLS: url.searchParams.get("ignoreTLS") === "true",
    requireTLS: !secure && url.searchParams.get("ignoreTLS") !== "true",
    ...(user === "" ? {} : { auth: { user, pass: decodeURIComponent(url.password) } }),
    connectionTimeout: timeout,
    greetingTimeout: timeout,
    socketTimeout: timeout,
  });
  return {
    async send(message) {
      await transport.sendMail({
        from: options.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html === undefined ? {} : { html: message.html }),
      });
    },
  };
}
