import { Link } from "@tanstack/react-router";
import { usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { auth } from "../auth.ts";
import { AuthAlert, AuthFrame, PasswordField, Submit } from "./sign-in.tsx";

/**
 * Senha nova pelo link do e-mail (spec 164). O link do Better Auth chega aqui com `?token=` (ou `?error=INVALID_TOKEN` quando venceu);
 * ao salvar, todas as sessões da pessoa são encerradas e ela entra de novo com a senha nova.
 */
export function ResetPasswordPage() {
  const { t } = usePreferences();
  const params = new URLSearchParams(globalThis.location.search);
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(
    params.get("error") !== null || token === "" ? { code: "INVALID_TOKEN" } : null,
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== repeat) {
      setError({ code: "PASSWORDS_DIFFER" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await auth.resetPassword({ token, newPassword: password });
      setDone(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const differ = typeof error === "object" && error !== null && "code" in error && error.code === "PASSWORDS_DIFFER";
  return (
    <AuthFrame heading="auth.trocar.titulo" lede="auth.trocar.subtitulo">
      {done ? (
        <div className="mt-9 flex flex-col gap-4">
          <p
            data-testid="reset-ok"
            className="m-0 rounded-[20px] border border-[var(--border)] bg-[var(--surface1)] p-5"
          >
            {t("auth.trocar.ok")}
          </p>
          <Link to="/sign-in" className="self-center text-[13px] text-[var(--accent)]">
            {t("auth.voltar")}
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-9 flex flex-col gap-4">
          <PasswordField
            id="reset-password"
            testId="reset-password"
            label={t("auth.senhaNova")}
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            hint={<span className="mt-1 block text-xs text-[var(--text3)]">{t("auth.senhaDica")}</span>}
          />
          <PasswordField
            id="reset-repeat"
            testId="reset-repeat"
            label={t("auth.senhaRepetir")}
            autoComplete="new-password"
            value={repeat}
            onChange={setRepeat}
          />
          <div className="pt-2">
            <Submit busy={busy} testId="reset-submit" label={t("auth.trocar.salvar")} />
          </div>
          <Link to="/sign-in" className="self-center text-[13px] text-[var(--accent)]">
            {t("auth.voltar")}
          </Link>
        </form>
      )}
      {differ ? (
        <p
          role="alert"
          data-testid="auth-error"
          className="m-0 mt-5 rounded-[14px] bg-[var(--error-bg)] px-4 py-3 text-[14px] text-[var(--error)]"
        >
          {t("auth.erro.senhasDiferentes")}
        </p>
      ) : (
        <AuthAlert error={error} />
      )}
    </AuthFrame>
  );
}
