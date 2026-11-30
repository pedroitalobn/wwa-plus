import { passkey } from "@better-auth/passkey";
import type { AuthProviders, EmailMessage, EmailSender, Identity, IdentityResolver } from "@wwa/core";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins/two-factor";
import pg from "pg";

/** Colunas em snake_case das nossas migrações (0003_auth.sql) para os campos do Better Auth. */
const at = { createdAt: "created_at", updatedAt: "updated_at" } as const;

export interface OAuthClient {
  readonly clientId: string;
  readonly clientSecret: string;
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
  /** Texto do e-mail de confirmação no idioma do pedido. */
  readonly verificationEmail: (input: {
    to: string;
    name: string;
    url: string;
    acceptLanguage: string | null;
  }) => EmailMessage;
  readonly google?: OAuthClient | undefined;
  readonly microsoft?: OAuthClient | undefined;
  /** Tentativas de login (e de código 2FA) por minuto e por IP de cliente; padrão 5. */
  readonly signInAttemptsPerMinute?: number;
  /**
   * Cabeçalho com o IP do cliente, escrito pelo balanceador na borda (ex.: `x-forwarded-for`, `cf-connecting-ip`). Sem um cabeçalho
   * confiável todos os pedidos dividiriam o mesmo limite de login; a borda precisa sobrescrever o valor vindo do cliente.
   */
  readonly clientIpHeader?: string;
}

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
};

/**
 * Auth próprio sobre o Better Auth (ADR 023): e-mail e senha com confirmação obrigatória, 2FA TOTP com códigos de recuperação,
 * passkeys, Google e Microsoft quando configurados, limite de tentativas e cookies seguros.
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
      ipAddress: { ipAddressHeaders: [options.clientIpHeader ?? "x-forwarded-for"] },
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
    emailAndPassword: { enabled: true, requireEmailVerification: true, minPasswordLength: 10, maxPasswordLength: 128 },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }, request) => {
        await options.email.send(
          options.verificationEmail({
            to: user.email,
            name: user.name,
            url,
            acceptLanguage: request?.headers.get("accept-language") ?? null,
          }),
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
        "/sign-in/email": { window: 60, max: options.signInAttemptsPerMinute ?? 5 },
        "/two-factor/verify-totp": { window: 60, max: options.signInAttemptsPerMinute ?? 5 },
      },
    },
    plugins: [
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
      after: createAuthMiddleware(async (ctx) => {
        const action = SECURITY_EVENTS[ctx.path];
        const userId = ctx.context.session?.user.id ?? ctx.context.newSession?.user.id;
        if (action === undefined || userId === undefined) return;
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
    providers: { google: options.google !== undefined, microsoft: options.microsoft !== undefined },
    close: () => pool.end(),
  };
}
