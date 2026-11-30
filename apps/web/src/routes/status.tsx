import pg from "pg"; // PROVA DE CI (E1-002): banco direto na interface — será revertido
import { useQuery } from "@tanstack/react-query";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { SystemStatus } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { api } from "../api.ts";
import { Preferences } from "./preferences.tsx";

const overallKey: Record<SystemStatus["overall"], MessageKey> = {
  ok: "status.geral.ok",
  degraded: "status.geral.degraded",
  down: "status.geral.down",
};
const overallTone: Record<SystemStatus["overall"], string> = {
  ok: "bg-[var(--success-bg)] text-[var(--success)]",
  degraded: "bg-[var(--warning-bg)] text-[var(--warning)]",
  down: "bg-[var(--error-bg)] text-[var(--error)]",
};

export function StatusPage() {
  const { t, locale } = usePreferences();
  const query = useQuery({ queryKey: ["system", "status"], queryFn: () => api.system.status(), refetchInterval: 5000 });

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-8 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <span className="text-2xl font-medium tracking-tight">
          <Rich text={t("app.marca")} />
        </span>
        <Preferences />
      </header>

      <section className="flex flex-col gap-2">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("status.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("status.subtitulo")}</p>
        <p>Olá, texto solto (prova de CI, E1-003)</p>
        <span hidden>{String(pg)}</span>
      </section>

      {query.isPending && (
        <p role="status" className="text-[var(--text2)]">
          {t("status.carregando")}
        </p>
      )}

      {query.isError && (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-[20px] bg-[var(--error-bg)] p-6 text-[var(--error)]"
        >
          <p className="m-0">{t("status.erroApi")}</p>
          <button
            type="button"
            onClick={() => query.refetch()}
            className="h-10 cursor-pointer rounded-full border border-current bg-transparent px-5 font-medium text-inherit"
          >
            {t("status.tentarDeNovo")}
          </button>
        </div>
      )}

      {query.data && (
        <section
          data-testid="status-card"
          className="flex flex-col gap-6 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-8 shadow-[var(--shadow-1)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              data-testid="overall"
              className={`rounded-full px-4 py-1 text-sm font-medium ${overallTone[query.data.overall]}`}
            >
              {t(overallKey[query.data.overall])}
            </span>
            <span className="text-sm text-[var(--text3)]">
              {t("status.verificadoEm", { data: formatDate(query.data.checkedAt, locale) })}
            </span>
          </div>
          <dl className="m-0 grid grid-cols-2 gap-4">
            <div>
              <dt className="text-sm text-[var(--text3)]">{t("status.versao")}</dt>
              <dd data-testid="version" className="m-0 text-xl font-medium">
                {query.data.version}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--text3)]">{t("status.ambiente")}</dt>
              <dd data-testid="environment" className="m-0 text-xl font-medium">
                {t(`ambiente.${query.data.environment}`)}
              </dd>
            </div>
          </dl>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {query.data.dependencies.map((dependency) => (
              <li
                key={dependency.kind}
                data-testid={`dependency-${dependency.kind}`}
                className="flex items-center justify-between rounded-[14px] bg-[var(--surface2)] px-4 py-3"
              >
                <span>{t(`dependencia.${dependency.kind}`)}</span>
                <span className={dependency.state === "ok" ? "text-[var(--success)]" : "text-[var(--error)]"}>
                  {t(`estado.${dependency.state}`)}
                  {dependency.latencyMs !== undefined && ` · ${t("latencia.ms", { ms: dependency.latencyMs })}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
