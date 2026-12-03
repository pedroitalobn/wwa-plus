import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

/**
 * Cliente de auth do navegador (spec 003): fala com `/api/auth/*` (Better Auth) pela mesma origem, com cookie de sessão.
 * Contrato HTTP em specs/003-identidade-acesso/contracts/auth-http.md. A interface usa só este cliente.
 */
export interface AuthUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly twoFactorEnabled: boolean;
  /** Nome de usuário (spec 164), único e minúsculo. */
  readonly username?: string | null;
  readonly displayUsername?: string | null;
  /** Celular confirmado, no formato internacional (spec 164). */
  readonly phoneNumber?: string | null;
  readonly phoneNumberVerified?: boolean | null;
}

/** E-mail se tem `@`; senão, nome de usuário. */
export const isEmail = (identifier: string) => identifier.includes("@");

export interface AuthSessionInfo {
  readonly id: string;
  readonly token: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: string;
  readonly userAgent: string | null;
  readonly ipAddress: string | null;
}

export interface PasskeyInfo {
  readonly id: string;
  readonly name: string | null;
  readonly createdAt: string | null;
  readonly deviceType: string;
}

/** Falha do auth com o código do Better Auth (ex.: EMAIL_NOT_VERIFIED, INVALID_EMAIL_OR_PASSWORD) e o status HTTP. */
export class AuthError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export function createAuthClient(options: { baseUrl: string; fetch?: typeof fetch }) {
  const doFetch = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const base = new URL("/api/auth/", options.baseUrl);

  async function call<A>(path: string, body?: unknown, method?: "GET" | "POST"): Promise<A> {
    const response = await doFetch(new URL(path, base), {
      method: method ?? (body === undefined ? "GET" : "POST"),
      credentials: "include",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const data = text === "" ? null : (JSON.parse(text) as unknown);
    if (!response.ok) {
      const code =
        (data as { code?: string } | null)?.code ?? (response.status === 429 ? "TOO_MANY_REQUESTS" : "UNKNOWN");
      throw new AuthError(code, response.status);
    }
    return data as A;
  }

  return {
    session: () => call<{ user: AuthUser; session: AuthSessionInfo } | null>("get-session"),
    signUp: (input: { name: string; email: string; password: string; callbackURL?: string }) =>
      call<{ user: AuthUser }>("sign-up/email", { ...input, callbackURL: input.callbackURL ?? "/" }),
    /** Entra com e-mail ou nome de usuário e senha (spec 164). */
    signIn: (input: { identifier: string; password: string }) => {
      const identifier = input.identifier.trim();
      return isEmail(identifier)
        ? call<{ twoFactorRedirect?: boolean; user?: AuthUser }>("sign-in/email", {
            email: identifier,
            password: input.password,
          })
        : call<{ twoFactorRedirect?: boolean; user?: AuthUser }>("sign-in/username", {
            username: identifier,
            password: input.password,
          });
    },
    /** Link de acesso no e-mail (aceita o nome de usuário); a resposta é a mesma com ou sem conta. */
    sendMagicLink: (identifier: string) =>
      call<{ status: boolean }>("sign-in/magic-link", { email: identifier.trim(), callbackURL: "/" }),
    /** Pede a troca da senha (aceita o nome de usuário); o link leva a `/reset-password`. */
    requestPasswordReset: (identifier: string) =>
      call<{ status: boolean }>("request-password-reset", {
        email: identifier.trim(),
        redirectTo: new URL("/reset-password", options.baseUrl).toString(),
      }),
    /** Define a senha nova com o token do link; encerra todas as sessões da pessoa. */
    resetPassword: (input: { token: string; newPassword: string }) =>
      call<{ status: boolean }>("reset-password", input),
    username: {
      available: (username: string) => call<{ available: boolean }>("is-username-available", { username }),
      change: (username: string) => call<{ status: boolean }>("update-user", { username }),
    },
    phone: {
      /** Manda o código: para entrar (só chega a celular confirmado) ou, com sessão, para cadastrar o celular. */
      sendCode: (phoneNumber: string) => call<{ message?: string }>("phone-number/send-otp", { phoneNumber }),
      /** Entra com o código do celular. */
      signIn: (input: { phoneNumber: string; code: string }) => call<{ status: boolean }>("phone-number/verify", input),
      /** Confirma o código e liga o celular à conta logada. */
      confirm: (input: { phoneNumber: string; code: string }) =>
        call<{ status: boolean }>("phone-number/verify", { ...input, updatePhoneNumber: true, disableSession: true }),
    },
    signInSocial: (provider: "google" | "microsoft") =>
      call<{ url: string; redirect: boolean }>("sign-in/social", { provider, callbackURL: "/" }),
    signOut: () => call<{ success: boolean }>("sign-out", {}),
    resendVerification: (email: string) => call("send-verification-email", { email, callbackURL: "/" }),
    twoFactor: {
      enable: (password: string) => call<{ totpURI: string; backupCodes: string[] }>("two-factor/enable", { password }),
      verifyTotp: (code: string) => call("two-factor/verify-totp", { code }),
      verifyBackupCode: (code: string) => call("two-factor/verify-backup-code", { code }),
      disable: (password: string) => call("two-factor/disable", { password }),
    },
    passkey: {
      list: () => call<PasskeyInfo[]>("passkey/list-user-passkeys"),
      async register(name: string) {
        const optionsJSON = await call<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
          `passkey/generate-register-options?name=${encodeURIComponent(name)}`,
        );
        const response = await startRegistration({ optionsJSON });
        return call<PasskeyInfo>("passkey/verify-registration", { response, name });
      },
      async signIn() {
        const optionsJSON = await call<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
          "passkey/generate-authenticate-options",
        );
        const response = await startAuthentication({ optionsJSON });
        return call("passkey/verify-authentication", { response });
      },
      remove: (id: string) => call("passkey/delete-passkey", { id }),
    },
    sessions: {
      list: () => call<AuthSessionInfo[]>("list-sessions"),
      revoke: (token: string) => call("revoke-session", { token }),
      revokeOthers: () => call("revoke-other-sessions", {}),
    },
  };
}

export type AuthClient = ReturnType<typeof createAuthClient>;
