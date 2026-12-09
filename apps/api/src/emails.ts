import type { AuthMessages } from "@wwa/adapters";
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

const tr = (acceptLanguage: string | null) => createTranslator(localeFrom(acceptLanguage));

/** Textos dos e-mails e das mensagens de celular do auth (specs 003 e 164), no idioma do pedido. */
export const authMessages: AuthMessages = {
  verification: ({ to, name, url, acceptLanguage }) => {
    const t = tr(acceptLanguage);
    return {
      to: to.toLowerCase(),
      subject: t("email.verificacao.assunto"),
      text: t("email.verificacao.texto", { nome: name, url }),
    };
  },
  magicLink: ({ to, name, url, acceptLanguage }) => {
    const t = tr(acceptLanguage);
    return { to: to.toLowerCase(), subject: t("email.link.assunto"), text: t("email.link.texto", { nome: name, url }) };
  },
  resetPassword: ({ to, name, url, acceptLanguage }) => {
    const t = tr(acceptLanguage);
    return {
      to: to.toLowerCase(),
      subject: t("email.senha.assunto"),
      text: t("email.senha.texto", { nome: name, url }),
    };
  },
  passwordlessBlocked: ({ to, name, acceptLanguage }) => {
    const t = tr(acceptLanguage);
    return {
      to: to.toLowerCase(),
      subject: t("email.semLink2fa.assunto"),
      text: t("email.semLink2fa.texto", { nome: name }),
    };
  },
  phoneCode: ({ to, code, acceptLanguage }) => ({
    to,
    code,
    locale: localeFrom(acceptLanguage),
    text: tr(acceptLanguage)("celular.codigo", { codigo: code }),
  }),
  phoneBlocked: ({ to, acceptLanguage }) => ({
    to,
    locale: localeFrom(acceptLanguage),
    text: tr(acceptLanguage)("celular.sem2fa"),
  }),
};

/** E-mail de confirmação (spec 003). */
export const verificationEmail = authMessages.verification;
