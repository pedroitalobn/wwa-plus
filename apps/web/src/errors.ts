import type { MessageKey } from "@wwa/i18n";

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
    default:
      return "erro.generico";
  }
}
