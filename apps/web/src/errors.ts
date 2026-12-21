import type { MessageKey } from "@wwa/i18n";

/** Por que um arquivo não entrou no Cérebro (spec 097). */
const SOURCE_KEYS: Readonly<Record<string, MessageKey>> = {
  unsupported: "cerebro.erro.unsupported",
  empty: "cerebro.erro.empty",
  protected: "cerebro.erro.protected",
  broken: "cerebro.erro.broken",
  too_large: "cerebro.erro.too_large",
  timeout: "cerebro.erro.timeout",
};

/** Código de erro padronizado da API → texto do catálogo (nunca a mensagem técnica). */
export function errorKey(error: unknown): MessageKey {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  switch (code) {
    case "NOT_FOUND":
      return "erro.naoEncontrado";
    case "UNAUTHORIZED":
      return "erro.semIdentidade";
    case "BAD_REQUEST":
      return "erro.invalido";
    case "SERVICE_UNAVAILABLE":
      return "erro.indisponivel";
    case "BLOCKED_URL":
      return "web.erro.bloqueada";
    case "SCRAPE_TIMEOUT":
      return "web.erro.tempo";
    case "PROXY_FAILED":
      return "web.erro.proxy";
    case "FETCH_FAILED":
      return "web.erro.falhou";
    case "SOCKS5_AUTH_UNSUPPORTED":
      return "web.erro.socks5";
    case "CONFLICT":
      return "web.erro.nomeRepetido";
    case "TWO_FACTOR_REQUIRED":
      return "erro.doisFatores";
    case "FORBIDDEN":
      return "erro.semPermissao";
    case "PAYLOAD_TOO_LARGE":
      return "cerebro.erro.too_large";
    case "UNREADABLE_SOURCE":
      return SOURCE_KEYS[(error as { data?: { problem?: string } }).data?.problem ?? ""] ?? "cerebro.erro.broken";
    case "CREDITS_EXHAUSTED":
      return "web.erro.creditos";
    default:
      return "erro.generico";
  }
}

const AUTH_CODES = new Set([
  "EMAIL_NOT_VERIFIED",
  "INVALID_EMAIL_OR_PASSWORD",
  "PASSWORD_TOO_SHORT",
  "INVALID_EMAIL",
  "INVALID_CODE",
  "TOO_MANY_REQUESTS",
  "INVALID_PASSWORD",
  "INVALID_TOKEN",
  "TWO_FACTOR_USE_PASSWORD",
  "USERNAME_IS_ALREADY_TAKEN",
  "INVALID_PHONE_NUMBER",
  "PHONE_NUMBER_EXIST",
]);

/** Códigos do Better Auth que dizem a mesma coisa que um código já traduzido (spec 164). */
const AUTH_ALIASES: Readonly<Record<string, MessageKey>> = {
  INVALID_USERNAME_OR_PASSWORD: "auth.erro.INVALID_EMAIL_OR_PASSWORD",
  INVALID_OTP: "auth.erro.INVALID_CODE",
  OTP_EXPIRED: "auth.erro.INVALID_CODE",
  OTP_NOT_FOUND: "auth.erro.INVALID_CODE",
  TOO_MANY_ATTEMPTS: "auth.erro.TOO_MANY_REQUESTS",
  USERNAME_TOO_SHORT: "auth.erro.usuarioInvalido",
  USERNAME_TOO_LONG: "auth.erro.usuarioInvalido",
  INVALID_USERNAME: "auth.erro.usuarioInvalido",
};

/** Código de erro do auth (Better Auth) → texto do catálogo. */
export function authErrorKey(error: unknown): MessageKey {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  if (code.startsWith("USER_ALREADY_EXISTS")) return "auth.erro.USER_ALREADY_EXISTS";
  if (code === "INVALID_BACKUP_CODE") return "auth.erro.INVALID_CODE";
  const alias = AUTH_ALIASES[code];
  if (alias !== undefined) return alias;
  if (AUTH_CODES.has(code)) return `auth.erro.${code}` as MessageKey;
  if (error instanceof Error && /webauthn|passkey|NotAllowed|credential/i.test(error.name + error.message))
    return "auth.erro.passkey";
  return "auth.erro.generico";
}
