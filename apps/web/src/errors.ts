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
    default:
      return "erro.generico";
  }
}
