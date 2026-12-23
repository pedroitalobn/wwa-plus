import { passkey } from "@better-auth/passkey";
import type {
  AuthProviders,
  EmailMessage,
  EmailSender,
  Identity,
  IdentityResolver,
  PhoneCodeSender,
  PhoneMessage,
} from "@wwa/core";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { magicLink } from "better-auth/plugins/magic-link";
import { phoneNumber } from "better-auth/plugins/phone-number";
import { twoFactor } from "better-auth/plugins/two-factor";
import { username } from "better-auth/plugins/username";
import pg from "pg";

/** Colunas em snake_case das nossas migrações (0003_auth.sql) para os campos do Better Auth. */
const at = { createdAt: "created_at", updatedAt: "updated_at" } as const;

export interface OAuthClient {
  readonly clientId: string;
  readonly clientSecret: string;
}

/** Textos das mensagens de auth no idioma do pedido (`Accept-Language`). */
export interface AuthMessages {
  /** Confirmação do e-mail no cadastro. */
  verification(input: { to: string; name: string; url: string; acceptLanguage: string | null }): EmailMessage;
  /** Link de acesso sem senha (spec 164). */
  magicLink(input: { to: string; name: string; url: string; acceptLanguage: string | null }): EmailMessage;
  /** Troca de senha (spec 164). */
  resetPassword(input: { to: string; name: string; url: string; acceptLanguage: string | null }): EmailMessage;
  /** Para conta com 2FA, no lugar do link: explica que a entrada é com senha e código. */
  passwordlessBlocked(input: { to: string; name: string; acceptLanguage: string | null }): EmailMessage;
  /** Código por celular (spec 164). */
  phoneCode(input: { to: string; code: string; acceptLanguage: string | null }): PhoneMessage;
  /** Para conta com 2FA, no lugar do código. */
  phoneBlocked(input: { to: string; acceptLanguage: string | null }): PhoneMessage;
}

export interface BetterAuthOptions {
  /** Login do serviço de auth (papel `wwa_auth`), separado do papel da aplicação. */
  readonly connectionString: string;
  /** Endereço público onde a pessoa abre o produto (ex.: http://localhost:5310); links de e-mail e passkey usam este. */
  readonly publicUrl: string;
  /** Segredo de assinatura de cookies e tokens (WWA_AUTH_SECRET, 32+ caracteres). */
  readonly secret: string;
  readonly production: boolean;
  readonly email: EmailSender;
  readonly messages: AuthMessages;
  /** Canal do código por celular (spec 164); sem ele, a entrada por celular fica desligada. */
  readonly phone?: PhoneCodeSender | undefined;
  readonly google?: OAuthClient | undefined;
  readonly microsoft?: OAuthClient | undefined;
  /** Tentativas de login (e de código 2FA) por minuto e por IP de cliente; padrão 5. */
  readonly signInAttemptsPerMinute?: number;
  /**
   * Cabeçalho com o IP do cliente, escrito pelo balanceador na borda (ex.: `x-forwarded-for`, `cf-connecting-ip`). Sem um cabeçalho
   * confiável todos os pedidos dividiriam o mesmo limite de login; a borda precisa sobrescrever o valor vindo do cliente.
   */
  readonly clientIpHeader?: string;
  /**
   * Proxies confiáveis entre a borda e a API (faixas CIDR). Cada proxy acrescenta o IP de quem o chamou ao `x-forwarded-for`; com mais
   * de um endereço no cabeçalho e sem esta lista, o Better Auth não escolhe nenhum e todos os pedidos dividem o mesmo limite. Lendo da
   * direita para a esquerda e pulando estes, sobra o IP que a borda viu. Padrão: redes privadas e loopback (Traefik, Caddy, Vite).
   */
  readonly trustedProxies?: readonly string[];
}

/** Redes privadas e loopback: a borda (Traefik), o Caddy do web e o proxy do Vite ficam aqui; o cliente nunca. */
export const PRIVATE_PROXIES = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "127.0.0.0/8",
  "::1/128",
  "fc00::/7",
] as const;

export interface BetterAuthService {
  /** Trata `/api/auth/*` (cadastro, login, 2FA, passkey, OAuth, sessões). */
  handler(request: Request): Promise<Response>;
  /** Identidade a partir do cookie de sessão. */
  readonly sessions: IdentityResolver;
  readonly providers: AuthProviders;
  close(): Promise<void>;
}

/** Ações que viram eventos de segurança da pessoa (spec 003, FR-010). */
const SECURITY_EVENTS: Readonly<Record<string, string>> = {
  "/two-factor/enable": "two_factor.enable_started",
  "/two-factor/verify-totp": "two_factor.verified",
  "/two-factor/disable": "two_factor.disabled",
  "/passkey/verify-registration": "passkey.added",
  "/passkey/delete-passkey": "passkey.removed",
  "/revoke-session": "session.revoked",
  "/revoke-other-sessions": "session.revoked_others",
  "/change-password": "password.changed",
  "/reset-password": "password.reset",
};

/** Celular no formato internacional E.164. */
export const PHONE_NUMBER = /^\+[1-9]\d{7,14}$/;

/** Domínio que nunca existe: troca o nome de usuário sem conta, para a resposta ser igual à de quem tem conta. */
const NOBODY = "@conta-inexistente.invalid";

/**
 * Auth próprio sobre o Better Auth (ADR 023): e-mail e senha com confirmação obrigatória, 2FA TOTP com códigos de recuperação,
 * passkeys, Google e Microsoft quando configurados, limite de tentativas e cookies seguros; nome de usuário, link no e-mail, troca de
 * senha que encerra as sessões e celular com código (spec 164).
 */
export function createBetterAuth(options: BetterAuthOptions): BetterAuthService {
  const pool = new pg.Pool({ connectionString: options.connectionString, max: 10 });
  pool.on("error", () => undefined);
  const origin = new URL(options.publicUrl).origin;

  const record = async (userId: string, action: string, request: Request | undefined) => {
    await pool.query("insert into security_events (user_id, action, ip_address, user_agent) values ($1, $2, $3, $4)", [
      userId,
      action,
      request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      request?.headers.get("user-agent")?.slice(0, 300) ?? null,
    ]);
  };

  const language = (request: Request | undefined) => request?.headers.get("accept-language") ?? null;
  const byEmail = async (email: string) =>
    (
      await pool.query<{ id: string; name: string; two_factor_enabled: boolean }>(
        "select id, name, two_factor_enabled from users where email = $1",
        [email.toLowerCase()],
      )
    ).rows[0];
  const byPhone = async (phone: string) =>
    (
      await pool.query<{ id: string; two_factor_enabled: boolean }>(
        "select id, two_factor_enabled from users where phone_number = $1 and phone_number_verified",
        [phone],
      )
    ).rows[0];
  const sendPhone = async (message: PhoneMessage) => {
    if (options.phone === undefined) throw APIError.from("NOT_IMPLEMENTED", { code: "PHONE_DISABLED", message: "" });
    await options.phone.send(message);
  };

  const socialProviders = {
    ...(options.google ? { google: { ...options.google } } : {}),
    ...(options.microsoft ? { microsoft: { ...options.microsoft, tenantId: "common" } } : {}),
  };

  const auth = betterAuth({
    appName: "WWA+",
    database: pool,
    baseURL: origin,
    basePath: "/api/auth",
    secret: options.secret,
    trustedOrigins: [origin],
    advanced: {
      database: { generateId: "uuid" },
      ipAddress: {
        ipAddressHeaders: [options.clientIpHeader ?? "x-forwarded-for"],
        trustedProxies: [...(options.trustedProxies ?? PRIVATE_PROXIES)],
      },
      useSecureCookies: options.production,
      cookiePrefix: "wwa",
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: options.production },
    },
    user: {
      modelName: "users",
      fields: { emailVerified: "email_verified", ...at },
    },
    session: {
      modelName: "sessions",
      fields: { userId: "user_id", expiresAt: "expires_at", ipAddress: "ip_address", userAgent: "user_agent", ...at },
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
    },
    account: {
      modelName: "accounts",
      fields: {
        accountId: "account_id",
        providerId: "provider_id",
        userId: "user_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        ...at,
      },
      accountLinking: { enabled: true, trustedProviders: ["google", "microsoft"] },
    },
    verification: { modelName: "verifications", fields: { expiresAt: "expires_at", ...at } },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }, request) => {
        await options.email.send(
          options.messages.resetPassword({ to: user.email, name: user.name, url, acceptLanguage: language(request) }),
        );
      },
      onPasswordReset: async ({ user }, request) => {
        await record(user.id, "password.reset", request).catch(() => undefined);
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }, request) => {
        await options.email.send(
          options.messages.verification({ to: user.email, name: user.name, url, acceptLanguage: language(request) }),
        );
      },
    },
    socialProviders,
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 100,
      customRules: {
        // Ler a própria sessão não tem o que adivinhar (cookie assinado), e toda tela faz isso. A contagem só zera depois de uma janela
        // inteira sem pedidos: um escritório atrás de um IP só chegava a 100 e ficava de fora.
        "/get-session": false,
        "/sign-in/email": { window: 60, max: options.signInAttemptsPerMinute ?? 5 },
        "/two-factor/verify-totp": { window: 60, max: options.signInAttemptsPerMinute ?? 5 },
        "/sign-in/username": { window: 60, max: options.signInAttemptsPerMinute ?? 5 },
        "/phone-number/verify": { window: 60, max: options.signInAttemptsPerMinute ?? 5 },
        "/sign-in/magic-link": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
        "/phone-number/send-otp": { window: 60, max: 3 },
      },
    },
    plugins: [
      // Nome de usuário (spec 164): gerado pelo banco no cadastro (0030_sign_in_options.sql), editável em Segurança.
      username({
        minUsernameLength: 3,
        maxUsernameLength: 30,
        usernameValidator: (value) => /^[a-zA-Z0-9_.]+$/.test(value),
        schema: { user: { fields: { displayUsername: "display_username" } } },
      }),
      // Link no e-mail (spec 164): só para quem já tem conta; quem tem 2FA recebe a explicação no lugar do link (o link pularia o
      // segundo fator).
      magicLink({
        disableSignUp: true,
        expiresIn: 60 * 10,
        sendMagicLink: async ({ email, url }, ctx) => {
          const person = await byEmail(email);
          if (person === undefined) return;
          const acceptLanguage = language(ctx?.request);
          await options.email.send(
            person.two_factor_enabled
              ? options.messages.passwordlessBlocked({ to: email, name: person.name, acceptLanguage })
              : options.messages.magicLink({ to: email, name: person.name, url, acceptLanguage }),
          );
        },
      }),
      // Celular com código (spec 164): sem cadastro por celular; o código só sai para quem está logado (cadastrando o celular) ou para
      // um celular confirmado de uma conta sem 2FA.
      phoneNumber({
        otpLength: 6,
        expiresIn: 60 * 5,
        allowedAttempts: 3,
        phoneNumberValidator: (value) => PHONE_NUMBER.test(value),
        schema: {
          user: { fields: { phoneNumber: "phone_number", phoneNumberVerified: "phone_number_verified" } },
        },
        sendOTP: async ({ phoneNumber: to, code }, ctx) => {
          const acceptLanguage = language(ctx?.request);
          const session = ctx === undefined ? null : await getSessionFromCtx(ctx).catch(() => null);
          if (session !== null) return sendPhone(options.messages.phoneCode({ to, code, acceptLanguage }));
          const owner = await byPhone(to);
          if (owner === undefined) return;
          await sendPhone(
            owner.two_factor_enabled
              ? options.messages.phoneBlocked({ to, acceptLanguage })
              : options.messages.phoneCode({ to, code, acceptLanguage }),
          );
        },
      }),
      twoFactor({
        issuer: "WWA+",
        schema: {
          user: { fields: { twoFactorEnabled: "two_factor_enabled" } },
          twoFactor: {
            modelName: "two_factors",
            fields: {
              backupCodes: "backup_codes",
              userId: "user_id",
              failedVerificationCount: "failed_verification_count",
              lockedUntil: "locked_until",
            },
          },
        },
      }),
      passkey({
        rpID: new URL(origin).hostname,
        rpName: "WWA+",
        origin,
        schema: {
          passkey: {
            modelName: "passkeys",
            fields: {
              publicKey: "public_key",
              userId: "user_id",
              credentialID: "credential_id",
              deviceType: "device_type",
              backedUp: "backed_up",
              createdAt: "created_at",
            },
          },
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Link e troca de senha aceitam o nome de usuário no lugar do e-mail.
        if (ctx.path === "/sign-in/magic-link" || ctx.path === "/request-password-reset") {
          const body = ctx.body as { email?: unknown } | undefined;
          if (body !== undefined && typeof body.email === "string" && !body.email.includes("@")) {
            const name = body.email.trim().toLowerCase();
            const found = await pool.query<{ email: string }>("select email from users where username = $1", [name]);
            body.email = found.rows[0]?.email ?? `${name.replace(/[^a-z0-9_.]/g, "") || "x"}${NOBODY}`;
          }
        }
        // O código do celular não substitui o 2FA, nem se o 2FA foi ligado depois do envio.
        if (ctx.path === "/phone-number/verify") {
          const body = ctx.body as { phoneNumber?: unknown; updatePhoneNumber?: unknown } | undefined;
          if (body?.updatePhoneNumber !== true && typeof body?.phoneNumber === "string") {
            const owner = await byPhone(body.phoneNumber);
            if (owner?.two_factor_enabled)
              throw APIError.from("FORBIDDEN", { code: "TWO_FACTOR_USE_PASSWORD", message: "" });
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const body = ctx.body as { username?: unknown; updatePhoneNumber?: unknown } | undefined;
        const action =
          ctx.path === "/update-user"
            ? typeof body?.username === "string"
              ? "username.changed"
              : undefined
            : ctx.path === "/phone-number/verify" && body?.updatePhoneNumber === true
              ? "phone.verified"
              : SECURITY_EVENTS[ctx.path];
        const userId = ctx.context.session?.user.id ?? ctx.context.newSession?.user.id;
        if (action === undefined || userId === undefined) return;
        if (ctx.context.returned instanceof Error) return;
        await record(userId, action, ctx.request).catch(() => undefined);
      }),
    },
  });

  const sessions: IdentityResolver = {
    async resolve(headers) {
      if (!headers.has("cookie")) return null;
      const found = await auth.api.getSession({ headers });
      if (found === null) return null;
      const identity: Identity = { userId: found.user.id, via: "session" };
      return identity;
    },
  };

  return {
    handler: (request) => auth.handler(request),
    sessions,
    providers: {
      google: options.google !== undefined,
      microsoft: options.microsoft !== undefined,
      phone: options.phone !== undefined,
    },
    close: () => pool.end(),
  };
}
