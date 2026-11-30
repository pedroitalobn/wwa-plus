export type ProxyKind = "http" | "https" | "socks5";

/** Perfil de proxy como a interface vê: sem usuário nem senha (spec 156, FR-006). */
export interface ProxyProfileRecord {
  readonly id: string;
  readonly name: string;
  readonly kind: ProxyKind;
  readonly host: string;
  readonly port: number;
  readonly hasCredentials: boolean;
  readonly isDefault: boolean;
  readonly createdAt: Date;
}

export interface NewProxyProfile {
  readonly name: string;
  readonly kind: ProxyKind;
  readonly host: string;
  readonly port: number;
  /** Credenciais já cifradas pela SecretBox, ou nada. */
  readonly credentialsSealed: string | null;
  readonly isDefault: boolean;
}

/** Proxy resolvido para uma raspagem, com credenciais abertas só em memória. */
export interface ProxySpec {
  readonly server: string;
  readonly username?: string;
  readonly password?: string;
}

export interface ScrapeOutcome {
  readonly url: string;
  readonly finalUrl: string;
  readonly status: number;
  readonly title: string;
  readonly markdown: string;
  readonly truncated: boolean;
  readonly links: { readonly internal: readonly string[]; readonly external: readonly string[] };
  readonly durationMs: number;
}

export interface ProxyTestOutcome {
  readonly status: number;
  readonly durationMs: number;
  readonly sample: string;
}

export type ScrapeErrorCode =
  | "BLOCKED_URL"
  | "TIMEOUT"
  | "PROXY_FAILED"
  | "FETCH_FAILED"
  | "SOCKS5_AUTH_UNSUPPORTED"
  | "UNAVAILABLE";

/** Falha conhecida do motor de raspagem (o provedor traduz a resposta do worker para um destes códigos). */
export class ScraperError extends Error {
  readonly code: ScrapeErrorCode;
  constructor(code: ScrapeErrorCode) {
    super(code);
    this.code = code;
  }
}

/** Porta do motor de raspagem (implementada em packages/adapters/src/providers/scraping/<id>). */
export interface WebScraper {
  scrape(input: { url: string; proxy: ProxySpec | null; timeoutMs: number }): Promise<ScrapeOutcome>;
  testProxy(proxy: ProxySpec): Promise<ProxyTestOutcome>;
}

/** Porta do cofre: cifra e abre segredos (envelope encryption; KMS em produção, chave local em desenvolvimento). */
export interface SecretBox {
  seal(plaintext: string): Promise<string>;
  open(sealed: string): Promise<string>;
}

/** O armazenamento lança quando já existe um perfil com o mesmo nome no workspace e ambiente. */
export class ProxyNameTaken extends Error {
  constructor() {
    super("nome de perfil de proxy já usado");
  }
}
