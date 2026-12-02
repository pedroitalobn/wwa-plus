import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { MessageKey } from "@wwa/i18n";
import { Orbita, Rich, usePreferences } from "@wwa/ui";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useState } from "react";
import { api } from "../api.ts";
import { auth, useRefreshIdentity, useSession } from "../auth.ts";
import { authErrorKey } from "../errors.ts";
import { updateSelection } from "../selection.ts";
import { SmokeStage } from "../smoke-stage.tsx";
import { Preferences } from "./preferences.tsx";

type Mode = "sign-in" | "create" | "sent" | "code";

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

/**
 * Entrar, criar conta, confirmação por e-mail e segundo fator (spec 003), em tela cheia: à esquerda o palco com a fumaça violeta e a
 * marca; à direita o formulário. Quem já tem sessão vai direto para o app.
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
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "form" | "passkey" | "google" | "microsoft">(null);

  useEffect(() => {
    if (session.data) void navigate({ to: "/" });
  }, [session.data, navigate]);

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
      if (mode === "create") {
        await auth.signUp({ name: name.trim(), email: email.trim(), password });
        setMode("sent");
        return;
      }
      if (mode === "code") {
        if (backup) await auth.twoFactor.verifyBackupCode(code.trim());
        else await auth.twoFactor.verifyTotp(code.trim());
        await done();
        return;
      }
      const result = await auth.signIn({ email: email.trim(), password });
      if (result.twoFactorRedirect) setMode("code");
      else await done();
    });
  };

  const title: MessageKey =
    mode === "create" ? "auth.criar.titulo" : mode === "code" ? "auth.codigo.titulo" : "auth.entrar.titulo";
  const subtitle: MessageKey =
    mode === "create" ? "auth.criar.subtitulo" : mode === "code" ? "auth.codigo.subtitulo" : "auth.entrar.subtitulo";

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
            <Rich text={t(title)} />
          </h1>
          <p {...focusIn(3)} className="wwa-focus-in m-0 mt-3 text-[15px] text-[var(--text2)]">
            {t(subtitle)}
          </p>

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
              <DevOutbox email={email.trim().toLowerCase()} />
              <button type="button" className={`${link} self-center`} onClick={() => setMode("sign-in")}>
                {t("auth.irEntrar")}
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-9 flex flex-col gap-4">
              {mode === "create" && (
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
              )}
              {mode !== "code" ? (
                <>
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
                    <label htmlFor="auth-password" className={labelText}>
                      {t("auth.senha")}
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        data-testid="auth-password"
                        className={`${field} pr-12`}
                        type={showPassword ? "text" : "password"}
                        autoComplete={mode === "create" ? "new-password" : "current-password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={t(showPassword ? "auth.ocultarSenha" : "auth.mostrarSenha")}
                        className="absolute right-1.5 top-[calc(50%+4px)] grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-[var(--text3)] hover:text-[var(--text1)]"
                      >
                        <EyeIcon open={!showPassword} />
                      </button>
                    </div>
                    {mode === "create" && (
                      <span className="mt-1 block text-xs text-[var(--text3)]">{t("auth.senhaDica")}</span>
                    )}
                  </div>
                </>
              ) : (
                <div {...focusIn(4)} className="wwa-focus-in flex flex-col gap-2">
                  <label className="block">
                    <span className={labelText}>{t(backup ? "auth.recuperacao" : "auth.codigo")}</span>
                    <input
                      data-testid="auth-code"
                      className={`${field} font-mono tracking-[0.3em]`}
                      inputMode={backup ? "text" : "numeric"}
                      autoComplete="one-time-code"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </label>
                  <button type="button" className={`${link} self-start`} onClick={() => setBackup(!backup)}>
                    {t(backup ? "auth.codigoApp" : "auth.codigoRecuperacao")}
                  </button>
                </div>
              )}

              <div {...focusIn(7)} className="wwa-focus-in pt-2">
                <button type="submit" data-testid="auth-submit" disabled={busy !== null} className={primary}>
                  {busy === "form" ? (
                    <Dots />
                  ) : (
                    <>
                      {t(mode === "create" ? "auth.criar" : mode === "code" ? "auth.confirmar" : "auth.entrar")}
                      <ArrowIcon />
                    </>
                  )}
                </button>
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

              {mode !== "code" && (
                <p {...focusIn(9)} className="wwa-focus-in m-0 mt-5 text-center text-[13px] text-[var(--text2)]">
                  <button
                    type="button"
                    data-testid="auth-switch"
                    className={link}
                    onClick={() => setMode(mode === "create" ? "sign-in" : "create")}
                  >
                    {t(mode === "create" ? "auth.irEntrar" : "auth.irCriar")}
                  </button>
                </p>
              )}
            </form>
          )}

          {error !== null && (
            <p
              role="alert"
              data-testid="auth-error"
              className="m-0 mt-5 rounded-[14px] bg-[var(--error-bg)] px-4 py-3 text-[14px] text-[var(--error)]"
            >
              {t(authErrorKey(error))}
            </p>
          )}
          {notice && <p className="m-0 mt-4 text-[14px] text-[var(--success)]">{notice}</p>}
        </div>
      </section>
    </main>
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

/** Em desenvolvimento, mostra o link de confirmação que "chegou" na caixa de saída local (dev.emails não existe em produção). */
function DevOutbox({ email }: { email: string }) {
  const { t } = usePreferences();
  const emails = useQuery({
    queryKey: ["dev", "emails", email],
    queryFn: () => api.dev.emails({ to: email }),
    retry: false,
    refetchInterval: 2000,
  });
  const latest = emails.data?.[0];
  const url = latest ? /https?:\/\/\S+/.exec(latest.text)?.[0] : undefined;
  if (url === undefined) return null;
  return (
    <div className="flex flex-col gap-1 rounded-[14px] border border-dashed border-[var(--border-visible)] p-3 text-sm">
      <span className="text-[var(--text3)]">{t("auth.devCaixa")}</span>
      <a data-testid="dev-verify-link" href={url} className="text-[var(--accent)]">
        {t("auth.devAbrir")}
      </a>
    </div>
  );
}
