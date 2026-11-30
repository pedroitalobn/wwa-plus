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

/** Provedores de login social configurados nesta instalação. */
export interface AuthProviders {
  readonly google: boolean;
  readonly microsoft: boolean;
}
