/** Uma mensagem é um texto com `{variáveis}` ou um par de plural. */
export type Message = string | { readonly one: string; readonly other: string };

export const SUPPORTED_LOCALES = ["pt-BR", "en", "es"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "pt-BR";

export type Vars = Readonly<Record<string, string | number>>;
