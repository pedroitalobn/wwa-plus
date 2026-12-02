import { useMutation, useQuery } from "@tanstack/react-query";
import { formatDate, type MessageKey } from "@wwa/i18n";
import { createWwaAdminClient, createWwaClient } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const row = "flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

/** Identidade de desenvolvimento escolhida (fora de produção); em produção vale a sessão do navegador. */
let devUserId: string | undefined;
const origin = globalThis.location.origin;
const admin = createWwaAdminClient({ baseUrl: origin, selection: () => ({ devUserId }) });
const api = createWwaClient({ baseUrl: origin, selection: () => ({ devUserId }) });

const codeOf = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";

/** Backoffice da WWA (spec 008): organizações de todos os clientes, impersonação somente leitura e auditoria do staff. */
export function Backoffice() {
  const { t } = usePreferences();
  const [who, setWho] = useState<string>("");
  const identities = useQuery({ queryKey: ["dev", "identities"], queryFn: () => api.dev.identities(), retry: false });
  const me = useQuery({
    queryKey: ["admin", "me", who],
    queryFn: () => admin.me(),
    enabled: who !== "" || identities.isError,
    retry: false,
  });

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-8 px-4 py-10 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <span className="text-2xl font-medium tracking-tight">
          <Rich text={t("admin.titulo")} />
        </span>
        {identities.data && (
          <label className="flex items-center gap-2 text-sm text-[var(--text2)]">
            {t("contexto.entrarComo")}
            <select
              data-testid="admin-dev-user"
              className={`${input} h-9 w-auto py-0`}
              value={who}
              onChange={(e) => {
                devUserId = e.target.value || undefined;
                setWho(e.target.value);
              }}
            >
              <option value="">{t("contexto.escolherPessoa")}</option>
              {identities.data.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {me.isError && (
        <p role="status" data-testid="admin-recusado" className={`m-0 ${card} text-[var(--text2)]`}>
          {t(
            codeOf(me.error) === "UNAUTHORIZED"
              ? "workspace.semIdentidade"
              : codeOf(me.error) === "TWO_FACTOR_REQUIRED"
                ? "admin.doisFatores"
                : "admin.naoStaff",
          )}
        </p>
      )}
      {me.isError && codeOf(me.error) === "TWO_FACTOR_REQUIRED" && (
        <a
          href="/seguranca"
          data-testid="admin-seguranca"
          className={`${primary} inline-flex items-center no-underline`}
        >
          {t("admin.ligarDoisFatores")}
        </a>
      )}
      {/* Em produção o backoffice mora em /admin/ no mesmo domínio do app: o login é o do app. */}
      {me.isError && codeOf(me.error) === "UNAUTHORIZED" && identities.isError && (
        <a href="/entrar" data-testid="admin-entrar" className={`${primary} inline-flex items-center no-underline`}>
          {t("admin.entrar")}
        </a>
      )}
      {me.data && <Staff role={me.data.role} key={who} />}
    </main>
  );
}

function Staff({ role }: { role: "super_admin" | "support" | "finance" }) {
  const { t } = usePreferences();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const orgs = useQuery({
    queryKey: ["admin", "orgs", search],
    queryFn: () => admin.organizations.list({ search }),
    retry: false,
  });
  return (
    <>
      <p className="m-0 text-[var(--text2)]" data-testid="admin-papel">
        {t(`admin.papel.${role}` as MessageKey)}
      </p>
      <section className={card}>
        <h2 className="m-0 text-xl font-medium">{t("admin.organizacoes")}</h2>
        <input
          data-testid="admin-busca"
          className={input}
          placeholder={t("admin.buscar")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {orgs.data?.map((o) => (
            <li key={o.id} data-testid="admin-org" className={row}>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{o.name}</span>
                <span className="text-xs text-[var(--text3)]">
                  {o.enterpriseName} · {t("admin.plano", { plano: o.planKey })} · {t("admin.pessoas", { n: o.people })}{" "}
                  · {t("admin.workspaces", { n: o.workspaces })}
                </span>
              </div>
              {(role === "support" || role === "super_admin") && (
                <button
                  type="button"
                  className="h-8 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)]"
                  onClick={() => setSelected(o.id)}
                >
                  {t("admin.verComoCliente")}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      {selected && <Impersonate organizationId={selected} key={selected} />}
      {role === "super_admin" && <StaffAudit />}
    </>
  );
}

function Impersonate({ organizationId }: { organizationId: string }) {
  const { t, locale } = usePreferences();
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState(15);
  const start = useMutation({ mutationFn: () => admin.impersonation.start({ organizationId, reason, minutes }) });
  const view = useQuery({
    queryKey: ["admin", "view", organizationId, start.data?.id],
    queryFn: () => admin.impersonation.view({ organizationId }),
    enabled: start.isSuccess,
    retry: false,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim().length >= 10) start.mutate();
  };
  if (view.data) {
    const v = view.data;
    return (
      <section className={card} data-testid="admin-visao">
        <h2 className="m-0 text-xl font-medium">{v.organization.name}</h2>
        <p
          data-testid="admin-somente-leitura"
          className="m-0 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-[var(--warning)]"
        >
          {t("admin.somenteLeitura", { hora: formatDate(v.expiresAt, locale), motivo: v.reason })}
        </p>
        <p className="m-0 text-sm text-[var(--text2)]">
          {v.organization.enterprise} · {t("admin.plano", { plano: v.plan })}
        </p>
        <h3 className="m-0 text-base font-medium">{t("admin.workspacesTitulo")}</h3>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {v.workspaces.map((w) => (
            <li key={w.id} className="text-sm">
              {w.name}
            </li>
          ))}
        </ul>
        <h3 className="m-0 text-base font-medium">{t("admin.pessoasTitulo")}</h3>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {v.people.map((p) => (
            <li key={p.email} data-testid="admin-pessoa" className="text-sm">
              {p.name} · {p.email}
            </li>
          ))}
        </ul>
        <h3 className="m-0 text-base font-medium">{t("admin.auditoriaRecente")}</h3>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {v.audit.map((a) => (
            <li key={`${a.action}-${a.at}`} className="text-sm text-[var(--text2)]">
              <code>{a.action}</code> · {formatDate(a.at, locale)}
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <form onSubmit={submit} className={card} data-testid="admin-impersonar">
      <h2 className="m-0 text-xl font-medium">{t("admin.verComoCliente")}</h2>
      <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
        {t("admin.motivo")}
        <textarea
          data-testid="admin-motivo"
          className={input}
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
        {t("admin.minutos")}
        <select className={input} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {[15, 30, 60].map((n) => (
            <option key={n} value={n}>
              {t("admin.minutosOpcao", { n })}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        data-testid="admin-abrir"
        className={primary}
        disabled={start.isPending || reason.trim().length < 10}
      >
        {t("admin.abrir")}
      </button>
      {(start.error ?? view.error) && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t("admin.naoStaff")}
        </p>
      )}
    </form>
  );
}

function StaffAudit() {
  const { t, locale } = usePreferences();
  const audit = useQuery({
    queryKey: ["admin", "audit"],
    queryFn: () => admin.audit.list(),
    retry: false,
    refetchInterval: 3000,
  });
  return (
    <section className={card} data-testid="admin-auditoria">
      <h2 className="m-0 text-xl font-medium">{t("admin.auditoriaStaff")}</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {audit.data?.map((a) => (
          <li key={a.id} data-testid="admin-auditoria-item" className={row}>
            <span>
              {a.actorName} · <code>{a.action}</code>
              {a.reason ? ` · ${a.reason}` : ""}
            </span>
            <span className="text-xs text-[var(--text3)]">{formatDate(a.at, locale)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
