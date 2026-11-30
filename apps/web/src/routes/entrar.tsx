import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { auth, useRefreshIdentity } from "../auth.ts";
import { authErrorKey } from "../errors.ts";
import { updateSelection } from "../selection.ts";

type Mode = "entrar" | "criar" | "enviado" | "codigo";

const card =
  "flex flex-col gap-4 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const label = "flex flex-col gap-1 text-sm text-[var(--text2)]";
const primary =
  "h-10 cursor-pointer rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-10 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-5 text-[var(--text1)] disabled:opacity-50";
const link = "cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-[var(--accent)] underline";

/** Entrar, criar conta, confirmação por e-mail e segundo fator (spec 003). */
export function SignInPage() {
  const { t } = usePreferences();
  const navigate = useNavigate();
  const refresh = useRefreshIdentity();
  const providers = useQuery({ queryKey: ["auth", "providers"], queryFn: () => api.auth.providers(), retry: false });
  const [mode, setMode] = useState<Mode>("entrar");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const done = async () => {
    updateSelection({ devUserId: undefined, workspaceId: undefined });
    await refresh();
    await navigate({ to: "/" });
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (mode === "criar") {
        await auth.signUp({ name: name.trim(), email: email.trim(), password });
        setMode("enviado");
        return;
      }
      if (mode === "codigo") {
        if (backup) await auth.twoFactor.verifyBackupCode(code.trim());
        else await auth.twoFactor.verifyTotp(code.trim());
        await done();
        return;
      }
      const result = await auth.signIn({ email: email.trim(), password });
      if (result.twoFactorRedirect) setMode("codigo");
      else await done();
    });
  };

  const title =
    mode === "criar" ? "auth.criar.titulo" : mode === "codigo" ? "auth.codigo.titulo" : "auth.entrar.titulo";

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6">
      <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
        <Rich text={t(title)} />
      </h1>

      {mode === "enviado" ? (
        <div className={card}>
          <p data-testid="auth-enviado" className="m-0">
            {t("auth.enviado", { email: email.trim().toLowerCase() })}
          </p>
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await auth.resendVerification(email.trim());
                setNotice(t("auth.reenviado"));
              })
            }
          >
            {t("auth.reenviar")}
          </button>
          <DevOutbox email={email.trim().toLowerCase()} />
          <button type="button" className={link} onClick={() => setMode("entrar")}>
            {t("auth.irEntrar")}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className={card}>
          {mode === "criar" && (
            <label className={label}>
              {t("auth.nome")}
              <input
                data-testid="auth-name"
                className={input}
                autoComplete="name"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          {mode !== "codigo" ? (
            <>
              <label className={label}>
                {t("auth.email")}
                <input
                  data-testid="auth-email"
                  className={input}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className={label}>
                {t("auth.senha")}
                <input
                  data-testid="auth-password"
                  className={input}
                  type="password"
                  autoComplete={mode === "criar" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                {mode === "criar" && <span className="text-xs text-[var(--text3)]">{t("auth.senhaDica")}</span>}
              </label>
            </>
          ) : (
            <>
              <label className={label}>
                {t(backup ? "auth.recuperacao" : "auth.codigo")}
                <input
                  data-testid="auth-code"
                  className={input}
                  inputMode={backup ? "text" : "numeric"}
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <button type="button" className={link} onClick={() => setBackup(!backup)}>
                {t(backup ? "auth.codigoApp" : "auth.codigoRecuperacao")}
              </button>
            </>
          )}
          <button type="submit" data-testid="auth-submit" disabled={busy} className={primary}>
            {t(mode === "criar" ? "auth.criar" : mode === "codigo" ? "auth.confirmar" : "auth.entrar")}
          </button>

          {mode === "entrar" && (
            <>
              <span className="text-center text-sm text-[var(--text3)]">{t("auth.ou")}</span>
              <button
                type="button"
                data-testid="auth-passkey"
                className={secondary}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await auth.passkey.signIn();
                    await done();
                  })
                }
              >
                {t("auth.passkey")}
              </button>
              {providers.data?.google && (
                <button
                  type="button"
                  className={secondary}
                  onClick={() =>
                    run(async () => {
                      globalThis.location.assign((await auth.signInSocial("google")).url);
                    })
                  }
                >
                  {t("auth.google")}
                </button>
              )}
              {providers.data?.microsoft && (
                <button
                  type="button"
                  className={secondary}
                  onClick={() =>
                    run(async () => {
                      globalThis.location.assign((await auth.signInSocial("microsoft")).url);
                    })
                  }
                >
                  {t("auth.microsoft")}
                </button>
              )}
            </>
          )}

          {mode !== "codigo" && (
            <button
              type="button"
              data-testid="auth-switch"
              className={link}
              onClick={() => setMode(mode === "criar" ? "entrar" : "criar")}
            >
              {t(mode === "criar" ? "auth.irEntrar" : "auth.irCriar")}
            </button>
          )}
        </form>
      )}

      {error !== null && (
        <p role="alert" data-testid="auth-error" className="m-0 text-[var(--error)]">
          {t(authErrorKey(error))}
        </p>
      )}
      {notice && <p className="m-0 text-[var(--success)]">{notice}</p>}
    </section>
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
