/** Mensagem de e-mail já renderizada no idioma da pessoa. */
export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
}

/** Porta de envio de e-mail (spec 003): caixa de saída local em desenvolvimento; provedor de produção em docs/99 #12. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

/** Mensagem curta para um celular (código de entrada), já no idioma da pessoa. */
export interface PhoneMessage {
  /** Número no formato internacional E.164 (ex.: `+5511999990000`). */
  readonly to: string;
  readonly text: string;
  /** O código sozinho, para canais que usam modelo com variável (ex.: modelo de autenticação do WhatsApp). */
  readonly code?: string;
  /** Idioma da pessoa (`pt-BR`, `en`, `es`), para escolher a versão aprovada do modelo. */
  readonly locale?: string;
}

/**
 * Porta de envio do código por celular (spec 164): caixa de saída local em desenvolvimento; em produção, WhatsApp pela Uniq ou SMS
 * (docs/99 #23). Sem implementação configurada, a entrada por celular fica oculta.
 */
export interface PhoneCodeSender {
  send(message: PhoneMessage): Promise<void>;
}

/** Jeitos de entrar que dependem de configuração da instalação. */
export interface AuthProviders {
  readonly google: boolean;
  readonly microsoft: boolean;
  /** Há canal para mandar o código por celular (spec 164). */
  readonly phone: boolean;
}
