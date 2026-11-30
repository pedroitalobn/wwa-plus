import { en } from "./catalog.en.ts";
import { es } from "./catalog.es.ts";
import { type Catalog, type MessageKey, ptBR } from "./catalog.pt-BR.ts";
import { DEFAULT_LOCALE, type Locale, type Message, SUPPORTED_LOCALES, type Vars } from "./types.ts";

export const catalogs: Readonly<Record<Locale, Catalog>> = { "pt-BR": ptBR, en, es };

/** Normaliza um idioma vindo do sistema, do navegador ou de um parâmetro (ex.: `pt_BR.UTF-8`, `en-US`, `es`). */
export function resolveLocale(input: string | null | undefined): Locale {
  if (!input) return DEFAULT_LOCALE;
  const tag = input.split(".")[0]?.replace("_", "-").toLowerCase() ?? "";
  if (tag.startsWith("pt")) return "pt-BR";
  if (tag.startsWith("en")) return "en";
  if (tag.startsWith("es")) return "es";
  return DEFAULT_LOCALE;
}

export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

function interpolate(text: string, vars: Vars | undefined): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

function pick(message: Message, vars: Vars | undefined, locale: Locale): string {
  if (typeof message === "string") return message;
  const count = Number(vars?.count ?? 0);
  return new Intl.PluralRules(locale).select(count) === "one" ? message.one : message.other;
}

export type Translate = (key: MessageKey, vars?: Vars) => string;

/** Tradutor para um idioma; chave ausente no catálogo cai no pt-BR. */
export function createTranslator(locale: Locale): Translate {
  const catalog = catalogs[locale];
  return (key, vars) => {
    const message: Message | undefined = catalog[key] ?? ptBR[key];
    if (message === undefined) return key;
    return interpolate(pick(message, vars, locale), vars);
  };
}

export function formatDate(date: Date | string, locale: Locale, options?: Intl.DateTimeFormatOptions): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat(locale, options ?? { dateStyle: "short", timeStyle: "medium" }).format(value);
}

export function formatNumber(value: number, locale: Locale, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, options).format(value);
}
