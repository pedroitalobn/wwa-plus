import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { MessageKey } from "@wwa/i18n";
import { isEmail } from "@wwa/sdk";
import { Orbita, Rich, usePreferences } from "@wwa/ui";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useState } from "react";
import { api } from "../api.ts";
import { auth, useRefreshIdentity, useSession } from "../auth.ts";
import { authErrorKey } from "../errors.ts";
import { updateSelection } from "../selection.ts";
import { SmokeStage } from "../smoke-stage.tsx";
import { Preferences } from "./preferences.tsx";

type Mode = "sign-in" | "create" | "sent" | "code" | "link" | "forgot" | "mailed" | "phone" | "phone-code";

const field =
  "mt-2 h-12 w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-4 text-[15px] text-[var(--text1)] font-[inherit] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[var(--text4)] focus:border-[var(--accent)] focus:shadow-[0_0_0_4px_var(--accent-subtle)]";
const labelText = "text-[13px] font-medium text-[var(--text2)]";
const primary =
  "group flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-0 bg-[var(--accent)] text-[15px] font-medium text-[var(--on-accent)] transition-[background-color,transform] duration-200 hover:bg-[var(--accent-hover)] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-60";
const secondary =
  "flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border-visible)] bg-transparent text-[14px] font-medium text-[var(--text1)] transition-[background-color,transform] duration-200 hover:bg-[var(--surface2)] active:scale-[.98] disabled:opacity-60";
const link =
  "cursor-pointer border-0 bg-transparent p-0 text-[13px] text-[var(--accent)] underline-offset-4 hover:underline";

/** Entrada em foco (design system: desfoque de 14px a 0 com opacidade), uma depois da outra. */
const focusIn = (i: number): { style: CSSProperties } => ({ style: { animationDelay: `${120 + i * 70}ms` } });

const TITLES: Record<Mode, readonly [MessageKey, MessageKey]> = {
  "sign-in": ["auth.entrar.titulo", "auth.entrar.subtitulo"],
  sent: ["auth.entrar.titulo", "auth.entrar.subtitulo"],
  create: ["auth.criar.titulo", "auth.criar.subtitulo"],
  code: ["auth.codigo.titulo", "auth.codigo.subtitulo"],
  link: ["auth.link.titulo", "auth.link.subtitulo"],
  forgot: ["auth.esqueci.titulo", "auth.esqueci.subtitulo"],
  mailed: ["auth.link.titulo", "auth.link.subtitulo"],
  phone: ["auth.celular.titulo", "auth.celular.subtitulo"],
  "phone-code": ["auth.celular.titulo", "auth.celular.subtitulo"],
};

/**
 * Moldura das telas de entrada, em tela cheia: à esquerda o palco com a fumaça violeta e a marca; à direita o formulário, com título
 * (uma palavra em itálico) e subtítulo.
 */
export function AuthFrame({ heading, lede, children }: { heading: MessageKey; lede: MessageKey; children: ReactNode }) {
  const { t } = usePreferences();
  return (
    <main
      className="relative grid min-h-dvh w-full grid-cols-1 gap-3 bg-[var(--background)] p-3 text-[var(--text1)] lg:grid-cols-[1.08fr_1fr]"
      data-testid="sign-in"
    >
      {/* Palco: fumaça, marca e a frase da WWA. */}
      <section className="relative min-h-[38vh] overflow-hidden rounded-[28px] bg-[var(--surface2)] shadow-[var(--shadow-2)] lg:min-h-0">
        <SmokeStage />
        {/* Véu no pé do palco para a frase ficar legível sobre a fumaça, nos dois modos. */}
        <div aria-hidden="true" className="stage-veil pointer-events-none absolute inset-x-0 bottom-0 h-1/2" />
        <div {...focusIn(0)} className="wwa-focus-in absolute left-6 top-6 flex items-center gap-3 text-[var(--text1)]">
          <Orbita size={40} />
          <span className="text-[22px] font-medium tracking-tight">
            <Rich text={t("app.marca")} />
          </span>
        </div>
        <div
          {...focusIn(1)}
          className="stage-copy wwa-focus-in absolute inset-x-6 bottom-7 hidden max-w-[26rem] text-[var(--text1)] sm:block"
        >
          <p className="m-0 text-[clamp(30px,3.4vw,44px)] font-medium leading-[1.02] tracking-[-0.035em]">
            <Rich text={t("auth.palco.titulo")} />
          </p>
          <p className="m-0 mt-3 text-[15px] text-[var(--text2)]">{t("auth.palco.apoio")}</p>
        </div>
      </section>

      {/* Formulário. */}
      <section className="relative flex items-center justify-center px-5 py-16 sm:px-10">
        <div className="absolute right-3 top-3 sm:right-6 sm:top-6">
          <Preferences />
        </div>
        <div className="w-full max-w-[380px]">
          <h1 {...focusIn(2)} className="wwa-focus-in m-0 text-[38px] font-medium leading-[1.02] tracking-[-0.035em]">
            <Rich text={t(heading)} />
          </h1>
          <p {...focusIn(3)} className="wwa-focus-in m-0 mt-3 text-[15px] text-[var(--text2)]">
            {t(lede)}
          </p>
          {children}
        </div>
      </section>
    </main>
  );
}

/** Campo de senha com o botão de mostrar e ocultar. */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  testId,
  hint,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  testId: string;
  hint?: ReactNode;
}) {
  const { t } = usePreferences();
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className={labelText}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          data-testid={testId}
          className={`${field} pr-12`}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={t(show ? "auth.ocultarSenha" : "auth.mostrarSenha")}
          className="absolute right-1.5 top-[calc(50%+4px)] grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-[var(--text3)] hover:text-[var(--text1)]"
        >
          <EyeIcon open={!show} />
        </button>
      </div>
      {hint}
    </div>
  );
}

/** Botão principal com os três pontos enquanto trabalha. */
export function Submit({ busy, label, testId }: { busy: boolean; label: string; testId: string }) {
  return (
    <button type="submit" data-testid={testId} disabled={busy} className={primary}>
      {busy ? (
        <Dots />
      ) : (
        <>
          {label}
          <ArrowIcon />
        </>
      )}
    </button>
  );
}

/** Erro do auth traduzido (nunca a mensagem técnica). */
export function AuthAlert({ error }: { error: unknown }) {
  const { t } = usePreferences();
  if (error === null) return null;
  return (
    <p
      role="alert"
      data-testid="auth-error"
      className="m-0 mt-5 rounded-[14px] bg-[var(--error-bg)] px-4 py-3 text-[14px] text-[var(--error)]"
    >
      {t(authErrorKey(error))}
    </p>
  );
}

/**
 * Entrar, criar conta, confirmação por e-mail e segundo fator (spec 003); e-mail ou nome de usuário, link no e-mail, esqueci a senha e
 * celular com código (spec 164). Quem já tem sessão vai direto para o app.
 */
export function SignInPage() {
  const { t } = usePreferences();
  const navigate = useNavigate();
  const refresh = useRefreshIdentity();
  const session = useSession();
  const providers = useQuery({ queryKey: ["auth", "providers"], queryFn: () => api.auth.providers(), retry: false });
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [mailedFrom, setMailedFrom] = useState<"link" | "forgot">("link");
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "form" | "passkey" | "google" | "microsoft">(null);

  useEffect(() => {
    if (session.data) void navigate({ to: "/" });
  }, [session.data, navigate]);

  const go = (next: Mode) => {
    setError(null);
    setNotice(null);
    setCode("");
    setMode(next);
  };

  const done = async () => {
    updateSelection({ devUserId: undefined, workspaceId: undefined });
    await refresh();
    await navigate({ to: "/" });
  };

  const run = async (which: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(which);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run("form", async () => {
      switch (mode) {
        case "create":
          await auth.signUp({ name: name.trim(), email: email.trim(), password });
          setMode("sent");
          return;
        case "code":
          if (backup) await auth.twoFactor.verifyBackupCode(code.trim());
          else await auth.twoFactor.verifyTotp(code.trim());
          await done();
          return;
        case "link":
        case "forgot":
          if (mode === "link") await auth.sendMagicLink(identifier);
          else await auth.requestPasswordReset(identifier);
          setMailedFrom(mode);
          setMode("mailed");
          return;
        case "phone":
          await auth.phone.sendCode(phone.replace(/[\s()-]/g, ""));
          setPhone(phone.replace(/[\s()-]/g, ""));
          setMode("phone-code");
          return;
        case "phone-code":
          await auth.phone.signIn({ phoneNumber: phone, code: code.trim() });
          await done();
          return;
        default: {
          const result = await auth.signIn({ identifier, password });
          if (result.twoFactorRedirect) setMode("code");
          else await done();
        }
      }
    });
  };

  const [title, subtitle] =
    mode === "mailed" && mailedFrom === "forgot"
      ? (["auth.esqueci.titulo", "auth.esqueci.subtitulo"] as const)
      : TITLES[mode];
  const back = (
    <button type="button" data-testid="auth-back" className={`${link} self-center`} onClick={() => go("sign-in")}>
      {t("auth.voltar")}
    </button>
  );

  return (
    <AuthFrame heading={title} lede={subtitle}>
      {mode === "sent" ? (
        <div {...focusIn(4)} className="wwa-focus-in mt-9 flex flex-col gap-4">
          <p
            data-testid="auth-enviado"
            className="m-0 rounded-[20px] border border-[var(--border)] bg-[var(--surface1)] p-5"
          >
            {t("auth.enviado", { email: email.trim().toLowerCase() })}
          </p>
          <button
            type="button"
            className={secondary}
            disabled={busy !== null}
            onClick={() =>
              run("form", async () => {
                await auth.resendVerification(email.trim());
                setNotice(t("auth.reenviado"));
              })
            }
          >
            {t("auth.reenviar")}
          </button>
          <DevOutbox to={email.trim().toLowerCase()} />
          <button type="button" className={`${link} self-center`} onClick={() => go("sign-in")}>
            {t("auth.irEntrar")}
          </button>
        </div>
      ) : mode === "mailed" ? (
        <div {...focusIn(4)} className="wwa-focus-in mt-9 flex flex-col gap-4">
          <p
            data-testid="auth-enviado"
            className="m-0 rounded-[20px] border border-[var(--border)] bg-[var(--surface1)] p-5"
          >
            {t("auth.linkEnviado", { quem: identifier.trim() })}
          </p>
          <DevOutbox to={isEmail(identifier) ? identifier.trim().toLowerCase() : undefined} />
          {back}
        </div>
      ) : (
        <form onSubmit={submit} className="mt-9 flex flex-col gap-4">
          {mode === "create" && (
            <>
              <label {...focusIn(4)} className="wwa-focus-in block">
                <span className={labelText}>{t("auth.nome")}</span>
                <input
                  data-testid="auth-name"
                  className={field}
                  autoComplete="name"
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label {...focusIn(5)} className="wwa-focus-in block">
                <span className={labelText}>{t("auth.email")}</span>
                <input
                  data-testid="auth-email"
                  className={field}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <div {...focusIn(6)} className="wwa-focus-in">
                <PasswordField
                  id="auth-password"
                  testId="auth-password"
                  label={t("auth.senha")}
                  autoComplete="new-password"
                  value={password}
                  onChange={setPassword}
                  hint={<span className="mt-1 block text-xs text-[var(--text3)]">{t("auth.senhaDica")}</span>}
                />
              </div>
            </>
          )}

          {(mode === "sign-in" || mode === "link" || mode === "forgot") && (
            <label {...focusIn(5)} className="wwa-focus-in block">
              <span className={labelText}>{t("auth.identificador")}</span>
              <input
                data-testid="auth-email"
                className={field}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </label>
          )}

          {mode === "sign-in" && (
            <div {...focusIn(6)} className="wwa-focus-in">
              <PasswordField
                id="auth-password"
                testId="auth-password"
                label={t("auth.senha")}
                autoComplete="current-password"
                value={password}
                onChange={setPassword}
              />
              <button type="button" data-testid="auth-forgot" className={`${link} mt-2`} onClick={() => go("forgot")}>
                {t("auth.esqueci")}
              </button>
            </div>
          )}

          {mode === "phone" && (
            <label {...focusIn(5)} className="wwa-focus-in block">
              <span className={labelText}>{t("auth.celular")}</span>
              <input
                data-testid="auth-phone-number"
                className={field}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+5511999990000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <span className="mt-1 block text-xs text-[var(--text3)]">{t("auth.celularDica")}</span>
            </label>
          )}

          {(mode === "code" || mode === "phone-code") && (
            <div {...focusIn(4)} className="wwa-focus-in flex flex-col gap-2">
              {mode === "phone-code" && (
                <p className="m-0 text-[14px] text-[var(--text2)]">{t("auth.codigoEnviado")}</p>
              )}
              <label className="block">
                <span className={labelText}>
                  {t(mode === "phone-code" ? "auth.codigoCelular" : backup ? "auth.recuperacao" : "auth.codigo")}
                </span>
                <input
                  data-testid="auth-code"
                  className={`${field} font-mono tracking-[0.3em]`}
                  inputMode={backup && mode === "code" ? "text" : "numeric"}
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              {mode === "code" ? (
                <button type="button" className={`${link} self-start`} onClick={() => setBackup(!backup)}>
                  {t(backup ? "auth.codigoApp" : "auth.codigoRecuperacao")}
                </button>
              ) : (
                <DevOutbox to={phone} />
              )}
            </div>
          )}

          <div {...focusIn(7)} className="wwa-focus-in pt-2">
            <Submit
              busy={busy === "form"}
              testId="auth-submit"
              label={t(
                mode === "create"
                  ? "auth.criar"
                  : mode === "code"
                    ? "auth.confirmar"
                    : mode === "link"
                      ? "auth.enviarLink"
                      : mode === "forgot"
                        ? "auth.enviarTroca"
                        : mode === "phone"
                          ? "auth.enviarCodigo"
                          : "auth.entrar",
              )}
            />
          </div>

          {mode === "sign-in" && (
            <div {...focusIn(8)} className="wwa-focus-in flex flex-col gap-3">
              <div className="my-3 flex items-center gap-3 text-[12px] text-[var(--text3)]">
                <span className="h-px flex-1 bg-[var(--border)]" />
                {t("auth.ou")}
                <span className="h-px flex-1 bg-[var(--border)]" />
              </div>
              <button
                type="button"
                data-testid="auth-passkey"
                className={secondary}
                disabled={busy !== null}
                onClick={() =>
                  run("passkey", async () => {
                    await auth.passkey.signIn();
                    await done();
                  })
                }
              >
                {busy === "passkey" ? <Dots /> : t("auth.passkey")}
              </button>
              <div className={`grid gap-3 ${providers.data?.phone ? "grid-cols-2" : "grid-cols-1"}`}>
                <button type="button" data-testid="auth-magic" className={secondary} onClick={() => go("link")}>
                  {t("auth.irLink")}
                </button>
                {providers.data?.phone && (
                  <button type="button" data-testid="auth-phone" className={secondary} onClick={() => go("phone")}>
                    {t("auth.irCelular")}
                  </button>
                )}
              </div>
              {(providers.data?.google || providers.data?.microsoft) && (
                <div className="grid grid-cols-2 gap-3">
                  {providers.data?.google && (
                    <Provider
                      busy={busy === "google"}
                      disabled={busy !== null}
                      onClick={() =>
                        run("google", async () => {
                          globalThis.location.assign((await auth.signInSocial("google")).url);
                        })
                      }
                    >
                      <GoogleIcon /> {t("auth.provedor.google")}
                    </Provider>
                  )}
                  {providers.data?.microsoft && (
                    <Provider
                      busy={busy === "microsoft"}
                      disabled={busy !== null}
                      onClick={() =>
                        run("microsoft", async () => {
                          globalThis.location.assign((await auth.signInSocial("microsoft")).url);
                        })
                      }
                    >
                      <MicrosoftIcon /> {t("auth.provedor.microsoft")}
                    </Provider>
                  )}
                </div>
              )}
            </div>
          )}

          {(mode === "sign-in" || mode === "create") && (
            <p {...focusIn(9)} className="wwa-focus-in m-0 mt-5 text-center text-[13px] text-[var(--text2)]">
              <button
                type="button"
                data-testid="auth-switch"
                className={link}
                onClick={() => go(mode === "create" ? "sign-in" : "create")}
              >
                {t(mode === "create" ? "auth.irEntrar" : "auth.irCriar")}
              </button>
            </p>
          )}
          {(mode === "link" || mode === "forgot" || mode === "phone" || mode === "phone-code") && back}
        </form>
      )}

      <AuthAlert error={error} />
      {notice && <p className="m-0 mt-4 text-[14px] text-[var(--success)]">{notice}</p>}
    </AuthFrame>
  );
}

function Provider({
  children,
  busy,
  disabled,
  onClick,
}: {
  children: ReactNode;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={secondary} disabled={disabled} onClick={onClick}>
      {busy ? <Dots /> : children}
    </button>
  );
}

/** Carregando: três pontos pulsando (design system, estado Loading). */
function Dots() {
  return (
    <span className="wwa-dots flex items-center gap-1.5" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

function ArrowIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
    >
      <path
        d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-[18px]">
      <path
        d="M1.8 10s3-5.6 8.2-5.6S18.2 10 18.2 10s-3 5.6-8.2 5.6S1.8 10 1.8 10Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="10" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      {!open && <path d="M3 3l14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />}
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[17px]">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path fill="#FBBC05" d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84Z" />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

function MicrosoftIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[16px]">
      <path fill="#F25022" d="M2 2h9.5v9.5H2z" />
      <path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" />
      <path fill="#00A4EF" d="M2 12.5h9.5V22H2z" />
      <path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" />
    </svg>
  );
}

/**
 * Em desenvolvimento, mostra o link ou o código que "chegou" na caixa de saída local (e-mails e mensagens de celular); `dev.emails` não
 * existe em produção.
 */
function DevOutbox({ to }: { to: string | undefined }) {
  const { t } = usePreferences();
  const emails = useQuery({
    queryKey: ["dev", "emails", to ?? "*"],
    queryFn: () => api.dev.emails(to === undefined ? {} : { to }),
    retry: false,
    refetchInterval: 2000,
  });
  const latest = emails.data?.[0];
  const url = latest ? /https?:\/\/\S+/.exec(latest.text)?.[0] : undefined;
  const code = latest && url === undefined ? /\b(\d{6})\b/.exec(latest.text)?.[1] : undefined;
  if (url === undefined && code === undefined) return null;
  return (
    <div className="flex flex-col gap-1 rounded-[14px] border border-dashed border-[var(--border-visible)] p-3 text-sm">
      <span className="text-[var(--text3)]">{t("auth.devCaixa")}</span>
      {url !== undefined ? (
        <a data-testid="dev-verify-link" href={url} className="text-[var(--accent)]">
          {t(url.includes("verify-email") ? "auth.devAbrir" : "auth.devLink")}
        </a>
      ) : (
        <span data-testid="dev-code" className="font-mono">
          {t("auth.devCodigo", { codigo: code ?? "" })}
        </span>
      )}
    </div>
  );
}
