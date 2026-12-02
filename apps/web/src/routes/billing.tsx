import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, formatNumber, type MessageKey } from "@wwa/i18n";
import type { BillingView, LedgerEntry } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { useReach } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const row = "flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

type Notice = "cobranca.confirmando" | "cobranca.confirmado" | "cobranca.pendente" | "cobranca.cancelado";

/** Tela "Cobrança" (spec 005): plano, saldo do ciclo, planos para assinar e a movimentação de créditos. Exige `billing.manage`. */
export function BillingPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, canInOrg, organization } = usePermissions();

  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (organization === undefined || !ready) body = null;
  else if (!canInOrg("billing.manage")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Billing organizationId={organization.id} />;

  return (
    <section className="flex flex-col gap-6" data-testid="cobranca">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("cobranca.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("cobranca.subtitulo")}</p>
      </div>
      {body}
    </section>
  );
}

function Plain({ text }: { text: string }) {
  return (
    <p role="status" className={`m-0 ${card} text-[var(--text2)]`}>
      {text}
    </p>
  );
}

function Billing({ organizationId }: { organizationId: string }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const reach = useReach();
  const billing = useQuery({
    queryKey: ["billing", organizationId],
    queryFn: () => api.billing.get({ organizationId }),
    retry: false,
  });
  const [notice, setNotice] = useState<Notice | null>(null);
  const confirmed = useRef(false);

  // Volta do pagamento: confirma pelo provedor uma vez e limpa o endereço.
  useEffect(() => {
    if (confirmed.current) return;
    const params = new URLSearchParams(globalThis.location.search);
    const sessionId = params.get("session");
    if (params.get("canceled") === "1") setNotice("cobranca.cancelado");
    if (sessionId === null) return;
    confirmed.current = true;
    setNotice("cobranca.confirmando");
    api.billing
      .confirm({ organizationId, sessionId })
      .then(async (r) => {
        setNotice(r.status === "paid" ? "cobranca.confirmado" : "cobranca.pendente");
        await client.invalidateQueries({ queryKey: ["billing"] });
      })
      .catch(() => setNotice("cobranca.pendente"))
      .finally(() => globalThis.history.replaceState(null, "", globalThis.location.pathname));
  }, [organizationId, client]);

  const checkout = useMutation({
    mutationFn: (planKey: string) => api.billing.checkout({ organizationId, planKey }),
    onSuccess: ({ url }) => globalThis.location.assign(url),
  });

  if (billing.error) return <Plain text={t(errorKey(billing.error))} />;
  const view = billing.data;
  if (view === undefined) return null;
  const current = view.plans.find((p) => p.key === view.account.planKey);
  const money = (cents: number) =>
    cents === 0
      ? t("cobranca.gratis")
      : t("cobranca.porMes", { valor: formatNumber(cents / 100, locale, { style: "currency", currency: "USD" }) });

  return (
    <>
      {notice && (
        <p role="status" data-testid="cobranca-aviso" className="m-0 rounded-[14px] bg-[var(--surface2)] px-4 py-3">
          {t(notice)}
        </p>
      )}
      <div className={card} data-testid="cobranca-plano">
        <h2 className="m-0 text-xl font-medium">
          {t("cobranca.planoAtual", { plano: current?.name ?? view.account.planKey })}
        </h2>
        <p data-testid="cobranca-saldo" className="m-0 text-2xl font-medium">
          {t("cobranca.saldo", {
            saldo: formatNumber(view.balance, locale),
            total: formatNumber(current?.creditsPerCycle ?? 0, locale),
          })}
        </p>
        <p className="m-0 text-sm text-[var(--text2)]">
          {t("cobranca.ciclo", { data: formatDate(view.account.cycleEnd, locale) })} ·{" "}
          {t(view.account.holderUserId === reach.data?.user.id ? "cobranca.titularVoce" : "cobranca.titularOutra")}
        </p>
      </div>

      <div className={card}>
        <h2 className="m-0 text-xl font-medium">{t("cobranca.planos")}</h2>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
          {view.plans.map((p) => (
            <li key={p.key} data-testid={`plano-${p.key}`} className={`${row} flex-col items-start`}>
              <span className="text-lg font-medium">{p.name}</span>
              <span>{money(p.priceUsdCents)}</span>
              <span className="text-sm text-[var(--text2)]">
                {t("cobranca.creditos", { creditos: formatNumber(p.creditsPerCycle, locale) })}
              </span>
              <span className="text-xs text-[var(--text3)]">
                {t("cobranca.limites", {
                  organizacoes: p.limits.organizations,
                  pessoas: p.limits.people,
                  agentes: p.limits.agents,
                })}
              </span>
              {p.key === view.account.planKey ? (
                <span className="text-sm font-medium">{t("cobranca.atual")}</span>
              ) : (
                p.priceUsdCents > 0 && (
                  <button
                    type="button"
                    data-testid={`assinar-${p.key}`}
                    className={primary}
                    disabled={checkout.isPending}
                    onClick={() => checkout.mutate(p.key)}
                  >
                    {t("cobranca.assinar")}
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
        {checkout.error && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(
              typeof checkout.error === "object" &&
                "code" in checkout.error &&
                checkout.error.code === "SERVICE_UNAVAILABLE"
                ? "cobranca.semProvedor"
                : errorKey(checkout.error),
            )}
          </p>
        )}
      </div>

      <Ledger view={view} />
    </>
  );
}

function Ledger({ view }: { view: BillingView }) {
  const { t, locale } = usePreferences();
  // Só motivos com rótulo aparecem; o resto (renovação, troca de plano) já se explica pelo tipo do lançamento.
  const reasonLabel = (e: LedgerEntry) =>
    e.reason === "web.scrape"
      ? t("cobranca.recurso.web.scrape")
      : (view.plans.find((p) => `plan.${p.key}` === e.reason)?.name ?? null);
  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("cobranca.movimentos")}</h2>
      {view.ledger.length === 0 && <p className="m-0 text-[var(--text2)]">{t("cobranca.semMovimentos")}</p>}
      <ol data-testid="ledger" className="m-0 flex list-none flex-col gap-2 p-0">
        {view.ledger.map((e) => (
          <li key={e.id} data-testid="ledger-entry" className={row}>
            <span>
              {t(`cobranca.tipo.${e.kind}` as MessageKey)}
              {reasonLabel(e) === null ? "" : ` · ${reasonLabel(e)}`}
            </span>
            <span className="flex items-center gap-3">
              <span className={`font-medium ${e.amount < 0 ? "text-[var(--text2)]" : ""}`}>
                {e.amount > 0 ? "+" : ""}
                {formatNumber(e.amount, locale)}
              </span>
              <span className="text-xs text-[var(--text3)]">{formatDate(e.createdAt, locale)}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
