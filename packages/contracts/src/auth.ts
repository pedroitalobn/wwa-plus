import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Auth (spec 003). Cadastro, login, 2FA, passkeys e sessões seguem a API HTTP do Better Auth em `/api/auth/*`
 * (specs/003-identidade-acesso/contracts/auth-http.md); aqui ficam só os procedimentos do nosso contrato.
 */
/** Logins sociais configurados e se há canal para o código por celular (spec 164). */
export const authProviders = z.object({ google: z.boolean(), microsoft: z.boolean(), phone: z.boolean() });

export const devEmail = z.object({
  id: z.number().int(),
  to: z.string(),
  subject: z.string(),
  text: z.string(),
  sentAt: z.iso.datetime({ offset: true }),
});

export type AuthProviders = z.infer<typeof authProviders>;
export type DevEmail = z.infer<typeof devEmail>;

export const authContract = {
  /** Quais logins sociais esta instalação oferece e se entra por celular (os botões só aparecem quando configurados). */
  providers: oc.output(authProviders),
};

/** Caixa de saída de desenvolvimento (só fora de produção). */
export const devEmailsContract = oc.input(z.object({ to: z.string().optional() })).output(z.array(devEmail));
