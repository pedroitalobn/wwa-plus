import type { EmailMessage, EmailSender, PhoneCodeSender } from "@wwa/core";

export interface OutboxEntry extends EmailMessage {
  readonly id: number;
  readonly sentAt: Date;
}

/**
 * Caixa de saída de desenvolvimento: guarda os últimos e-mails em memória para a tela e os testes lerem, e avisa no log que um
 * e-mail saiu (sem o corpo, que pode ter links de uso único). Também guarda as mensagens de código por celular (spec 164), com o
 * número no `to` e o assunto `SMS`. Nunca em produção.
 */
export function createDevOutbox(options: { limit?: number; log?: (entry: Record<string, unknown>) => void } = {}) {
  const limit = options.limit ?? 50;
  const entries: OutboxEntry[] = [];
  let seq = 0;
  const sender: EmailSender = {
    async send(message) {
      seq += 1;
      entries.unshift({ ...message, id: seq, sentAt: new Date() });
      entries.splice(limit);
      options.log?.({ level: "info", msg: "e-mail na caixa de saída de desenvolvimento", subject: message.subject });
    },
  };
  const phone: PhoneCodeSender = {
    async send(message) {
      seq += 1;
      entries.unshift({ to: message.to, subject: "SMS", text: message.text, id: seq, sentAt: new Date() });
      entries.splice(limit);
      options.log?.({ level: "info", msg: "mensagem de celular na caixa de saída de desenvolvimento" });
    },
  };
  return {
    sender,
    phone,
    list: (to?: string) => entries.filter((e) => to === undefined || e.to === to.toLowerCase()),
    clear: () => entries.splice(0),
  };
}

export type DevOutbox = ReturnType<typeof createDevOutbox>;
