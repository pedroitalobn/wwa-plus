import type { EmailMessage } from "@wwa/core";
import { createTranslator, resolveLocale } from "@wwa/i18n";

/** Idioma do e-mail pelo `Accept-Language` do pedido (primeira língua suportada; senão o padrão). */
export function localeFrom(acceptLanguage: string | null) {
  for (const part of (acceptLanguage ?? "").split(",")) {
    const tag = part.split(";")[0]?.trim();
    if (tag) {
      const locale = resolveLocale(tag);
      if (tag.toLowerCase().startsWith(locale.slice(0, 2).toLowerCase())) return locale;
    }
  }
  return resolveLocale(undefined);
}

export function verificationEmail(input: {
  to: string;
  name: string;
  url: string;
  acceptLanguage: string | null;
}): EmailMessage {
  const t = createTranslator(localeFrom(input.acceptLanguage));
  return {
    to: input.to.toLowerCase(),
    subject: t("email.verificacao.assunto"),
    text: t("email.verificacao.texto", { nome: input.name, url: input.url }),
  };
}
