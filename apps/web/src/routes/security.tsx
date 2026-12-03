import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate } from "@wwa/i18n";
import { Rich, usePreferences } from "@wwa/ui";
import { useState } from "react";
import { api } from "../api.ts";
import { auth, SESSION_KEY, useSession } from "../auth.ts";
import { useReach } from "../context-bar.tsx";
import { authErrorKey, errorKey } from "../errors.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const row = "flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

/** Segurança da pessoa: 2FA, passkeys, sessões e a política de 2FA das organizações em que ela tem organization.security (specs 003 e 004). */
export function SecurityPage() {
  const { t } = usePreferences();
  const session = useSession();
  const user = session.data?.user;
  if (user === undefined) {
    return (
      <p role="status" className={`m-0 ${card} text-[var(--text2)]`}>
        {t("erro.semIdentidade")}
      </p>
    );
  }
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("seg.titulo")} />
        </h1>
        <p data-testid="seg-conta" className="m-0 text-[var(--text2)]">
          {t("seg.conta", { nome: user.name, email: user.email })}
        </p>
      </div>
      <SignInMethods
        username={user.username ?? ""}
        phone={user.phoneNumberVerified ? (user.phoneNumber ?? null) : null}
      />
      <TwoFactor enabled={user.twoFactorEnabled} />
      <Passkeys />
      <Sessions currentToken={session.data?.session.token ?? ""} />
      <OrgPolicy />
    </section>
  );
}

/** Como a pessoa entra (spec 164): nome de usuário trocável e celular confirmado por código. */
function SignInMethods({ username, phone }: { username: string; phone: string | null }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const providers = useQuery({ queryKey: ["auth", "providers"], queryFn: () => api.auth.providers(), retry: false });
  const [name, setName] = useState(username);
  const [number, setNumber] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const act = async (work: () => Promise<void>) => {
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    }
  };
  const clean = number.replace(/[\s()-]/g, "");
  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("seg.acesso.titulo")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("seg.acesso.dica")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("seg.usuario")}
          <input
            data-testid="seg-usuario"
            className={input}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button
          type="button"
          data-testid="seg-usuario-salvar"
          className={primary}
          disabled={name.trim() === "" || name.trim().toLowerCase() === username}
          onClick={() =>
            act(async () => {
              await auth.username.change(name.trim());
              await client.invalidateQueries({ queryKey: SESSION_KEY });
              setNotice(t("seg.usuarioSalvo"));
            })
          }
        >
          {t("seg.usuarioSalvar")}
        </button>
      </div>
      <span className="text-xs text-[var(--text3)]">{t("seg.usuarioDica")}</span>

      <div className={row}>
        <span className="text-sm text-[var(--text2)]">{t("seg.celular")}</span>
        <span data-testid="seg-celular" className="font-mono text-sm">
          {phone ?? t("seg.celularNenhum")}
        </span>
      </div>
      {providers.data?.phone === false ? (
        <p className="m-0 text-sm text-[var(--text3)]">{t("seg.celularIndisponivel")}</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
            {t("auth.celular")}
            <input
              data-testid="seg-celular-numero"
              className={input}
              type="tel"
              inputMode="tel"
              placeholder="+5511999990000"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
            />
          </label>
          {code === null ? (
            <button
              type="button"
              data-testid="seg-celular-enviar"
              className={primary}
              disabled={clean === ""}
              onClick={() =>
                act(async () => {
                  await auth.phone.sendCode(clean);
                  setCode("");
                })
              }
            >
              {t("seg.celularEnviar")}
            </button>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
                {t("seg.celularCodigo")}
                <input
                  data-testid="seg-celular-codigo"
                  className={`${input} font-mono`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <button
                type="button"
                data-testid="seg-celular-confirmar"
                className={primary}
                disabled={code.trim() === ""}
                onClick={() =>
                  act(async () => {
                    await auth.phone.confirm({ phoneNumber: clean, code: code.trim() });
                    setCode(null);
                    setNumber("");
                    await client.invalidateQueries({ queryKey: SESSION_KEY });
                    setNotice(t("seg.celularOk"));
                  })
                }
              >
                {t("seg.celularConfirmar")}
              </button>
            </>
          )}
        </div>
      )}
      {notice && (
        <p data-testid="seg-acesso-ok" className="m-0 text-sm text-[var(--success)]">
          {notice}
        </p>
      )}
      {error !== null && (
        <p role="alert" className="m-0 text-sm text-[var(--error)]">
          {t(authErrorKey(error))}
        </p>
      )}
    </div>
  );
}

function TwoFactor({ enabled }: { enabled: boolean }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<unknown>(null);
  const refresh = () => client.invalidateQueries();
  const act = async (work: () => Promise<void>) => {
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    }
  };
  const secret = setup ? (new URL(setup.totpURI).searchParams.get("secret") ?? "") : "";
  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-xl font-medium">{t("seg.2fa.titulo")}</h2>
        <span data-testid="seg-2fa-estado" className={enabled ? "text-[var(--success)]" : "text-[var(--text3)]"}>
          {t(enabled ? "seg.2fa.ligado" : "seg.2fa.desligado")}
        </span>
      </div>
      {setup === null ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
            {t("seg.2fa.senha")}
            <input
              data-testid="seg-2fa-senha"
              className={input}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button
            type="button"
            data-testid="seg-2fa-acao"
            className={primary}
            disabled={password === ""}
            onClick={() =>
              act(async () => {
                if (enabled) {
                  await auth.twoFactor.disable(password);
                  await refresh();
                } else setSetup(await auth.twoFactor.enable(password));
                setPassword("");
              })
            }
          >
            {t(enabled ? "seg.2fa.desligar" : "seg.2fa.ligar")}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm text-[var(--text2)]">{t("seg.2fa.passo")}</p>
          <code data-testid="seg-2fa-uri" className="break-all rounded-[14px] bg-[var(--surface2)] p-3 text-xs">
            {setup.totpURI}
          </code>
          <p data-testid="seg-2fa-segredo" className="m-0 text-sm">
            {t("seg.2fa.segredo", { segredo: secret })}
          </p>
          <p className="m-0 text-sm text-[var(--text2)]">{t("seg.2fa.recuperacao")}</p>
          <ul data-testid="seg-2fa-recuperacao" className="m-0 grid list-none grid-cols-2 gap-1 p-0 font-mono text-sm">
            {setup.backupCodes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <input
              data-testid="seg-2fa-codigo"
              className={input}
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button
              type="button"
              data-testid="seg-2fa-confirmar"
              className={primary}
              onClick={() =>
                act(async () => {
                  await auth.twoFactor.verifyTotp(code.trim());
                  setSetup(null);
                  setCode("");
                  await client.invalidateQueries({ queryKey: SESSION_KEY });
                  await refresh();
                })
              }
            >
              {t("seg.2fa.confirmar")}
            </button>
          </div>
        </div>
      )}
      {error !== null && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(authErrorKey(error))}
        </p>
      )}
    </div>
  );
}

function Passkeys() {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const passkeys = useQuery({ queryKey: ["auth", "passkeys"], queryFn: () => auth.passkey.list(), retry: false });
  const [name, setName] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["auth", "passkeys"] });
  const add = useMutation({
    mutationFn: () => auth.passkey.register(name.trim() || "Passkey"),
    onSuccess: async () => {
      setName("");
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => auth.passkey.remove(id), onSuccess: refresh });
  const error = add.error ?? remove.error;
  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("seg.passkeys.titulo")}</h2>
      {passkeys.data?.length === 0 && <p className="m-0 text-[var(--text2)]">{t("seg.passkeys.vazio")}</p>}
      <ul data-testid="seg-passkeys" className="m-0 flex list-none flex-col gap-2 p-0">
        {passkeys.data?.map((p) => (
          <li key={p.id} data-testid="seg-passkey" className={row}>
            <span>
              {p.name ?? "Passkey"}
              {p.createdAt && <span className="text-sm text-[var(--text3)]"> · {formatDate(p.createdAt, locale)}</span>}
            </span>
            <button type="button" className={secondary} onClick={() => remove.mutate(p.id)}>
              {t("seg.passkeys.remover")}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("seg.passkeys.nome")}
          <input
            data-testid="seg-passkey-nome"
            className={input}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button
          type="button"
          data-testid="seg-passkey-adicionar"
          className={primary}
          disabled={add.isPending}
          onClick={() => add.mutate()}
        >
          {t("seg.passkeys.adicionar")}
        </button>
      </div>
      {error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(authErrorKey(error))}
        </p>
      )}
    </div>
  );
}

function Sessions({ currentToken }: { currentToken: string }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const sessions = useQuery({ queryKey: ["auth", "sessions"], queryFn: () => auth.sessions.list(), retry: false });
  const refresh = () => client.invalidateQueries({ queryKey: ["auth", "sessions"] });
  const revoke = useMutation({ mutationFn: (token: string) => auth.sessions.revoke(token), onSuccess: refresh });
  const revokeOthers = useMutation({ mutationFn: () => auth.sessions.revokeOthers(), onSuccess: refresh });
  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("seg.sessoes.titulo")}</h2>
      <ul data-testid="seg-sessoes" className="m-0 flex list-none flex-col gap-2 p-0">
        {sessions.data?.map((s) => (
          <li key={s.id} data-testid="seg-sessao" className={row}>
            <span className="min-w-0 break-words text-sm">
              {(s.userAgent ?? "—").slice(0, 80)} · {t("seg.sessoes.desde", { data: formatDate(s.createdAt, locale) })}
            </span>
            {s.token !== currentToken && (
              <button type="button" className={secondary} onClick={() => revoke.mutate(s.token)}>
                {t("seg.sessoes.encerrar")}
              </button>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        data-testid="seg-encerrar-outras"
        className={secondary}
        onClick={() => revokeOthers.mutate()}
      >
        {t("seg.sessoes.encerrarOutras")}
      </button>
    </div>
  );
}

function OrgPolicy() {
  const { t } = usePreferences();
  const client = useQueryClient();
  const reach = useReach();
  const organizations = reach.data?.organizations ?? [];
  // Quem muda a política é quem tem organization.security na organização (spec 004), não só a dona.
  const permissions = useQueries({
    queries: organizations.map((o) => ({
      queryKey: ["authz", "me", reach.data?.user.id, o.id, undefined],
      queryFn: () => api.authz.me({ organizationId: o.id }),
      retry: false,
    })),
  });
  const owned = organizations.filter((_, i) => permissions[i]?.data?.permissions.includes("organization.security"));
  const toggle = useMutation({
    mutationFn: (input: { organizationId: string; required: boolean }) => api.organizations.setRequireTwoFactor(input),
    onSuccess: () => client.invalidateQueries(),
  });
  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("seg.org.titulo")}</h2>
      {owned.length === 0 && <p className="m-0 text-[var(--text2)]">{t("seg.org.vazio")}</p>}
      {owned.map((o) => (
        <label key={o.id} data-testid="seg-org" className={`${row} cursor-pointer`}>
          <span>
            {o.name} · {t("seg.org.exigir")}
          </span>
          <input
            type="checkbox"
            data-testid={`seg-org-2fa-${o.id}`}
            checked={o.requireTwoFactor}
            onChange={(e) => toggle.mutate({ organizationId: o.id, required: e.target.checked })}
          />
        </label>
      ))}
      {toggle.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(toggle.error))}
        </p>
      )}
    </div>
  );
}
