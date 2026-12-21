import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatNumber, type MessageKey } from "@wwa/i18n";
import type { ModelOverview, ModelTeam, ModelVendor } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { useState } from "react";
import { api } from "../api.ts";
import { Failure, Gate } from "../gate.tsx";
import { dollars, ModelSelect, TEAMS, useCountryName, usePickText, VendorKeyForm } from "../model-choice.tsx";
import { usePermissions } from "../permissions.ts";
import { useModels } from "../queries.ts";
import { card, label, secondary } from "../styles.ts";

/** Modelos (spec 131): o time padrão, o modelo de cada agente e o porquê, as chaves dos fornecedores e o catálogo curado. */
export function ModelsPage() {
  const { t } = usePreferences();
  return (
    <section className="flex flex-col gap-6" data-testid="modelos">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("modelos.titulo")} />
        </h1>
        <p className="m-0 max-w-[62ch] text-[var(--text2)]">{t("modelos.explica")}</p>
      </div>
      <Gate permission="agents.run">
        <Models />
      </Gate>
    </section>
  );
}

function Models() {
  const overview = useModels();
  const canManage = usePermissions().can("agents.manage");
  if (overview.error) return <Failure error={overview.error} />;
  if (overview.data === undefined) return null;
  return (
    <>
      <Vendors overview={overview.data} canManage={canManage} />
      <DefaultTeam overview={overview.data} canManage={canManage} />
      <AgentModels overview={overview.data} canManage={canManage} />
      <Catalog overview={overview.data} />
    </>
  );
}

function Vendors({ overview, canManage }: { overview: ModelOverview; canManage: boolean }) {
  const { t } = usePreferences();
  return (
    <div className={card}>
      <h2 className="m-0 text-[22px] font-medium">{t("modelos.fornecedores")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]" data-testid="modelos-situacao">
        {t(overview.demo ? "modelos.avisoDemo" : "modelos.fornecedoresExplica")}
      </p>
      {!canManage && <p className="m-0 text-sm text-[var(--text3)]">{t("modelos.semPermissao")}</p>}
      <ul className="m-0 flex list-none flex-col p-0">
        {overview.vendors.map((v) => (
          <Vendor key={v.id} vendor={v} canManage={canManage} />
        ))}
      </ul>
    </div>
  );
}

function Vendor({ vendor, canManage }: { vendor: ModelVendor; canManage: boolean }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const country = useCountryName();
  const [open, setOpen] = useState(false);
  const disconnect = useMutation({
    mutationFn: () => api.models.disconnect({ vendor: vendor.id }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["models"] }),
  });
  return (
    <li
      data-testid="fornecedor"
      data-vendor={vendor.id}
      className="flex flex-col gap-3 border-b border-[var(--border)] py-3 last:border-b-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium">{vendor.name}</span>
          <span className="block text-sm text-[var(--text2)]" data-testid="fornecedor-estado">
            {vendor.connection !== null
              ? t("modelos.conectado", { final: vendor.connection.keyHint, count: vendor.served })
              : vendor.shared
                ? t("modelos.daInstalacao", { count: vendor.served })
                : vendor.gateway
                  ? t("modelos.gateway")
                  : country(vendor.country)}
          </span>
        </span>
        {canManage &&
          (vendor.connection !== null ? (
            <button
              type="button"
              data-testid="fornecedor-remover"
              className={secondary}
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate()}
            >
              {t("modelos.desconectar")}
            </button>
          ) : (
            <button
              type="button"
              data-testid="fornecedor-abrir"
              className={secondary}
              aria-expanded={open}
              aria-label={t("modelos.conectarNome", { nome: vendor.name })}
              onClick={() => setOpen(!open)}
            >
              {t("modelos.conectar")}
            </button>
          ))}
      </div>
      {open && vendor.connection === null && <VendorKeyForm vendor={vendor} onDone={() => setOpen(false)} />}
      <Failure error={disconnect.error} />
    </li>
  );
}

function DefaultTeam({ overview, canManage }: { overview: ModelOverview; canManage: boolean }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const set = useMutation({
    mutationFn: (team: ModelTeam) => api.models.setDefaultTeam({ team }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["models"] }),
  });
  return (
    <div className={card}>
      <h2 className="m-0 text-[22px] font-medium">{t("modelos.timePadrao")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("modelos.timePadraoExplica")}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {TEAMS.map((team) => {
          const on = overview.defaultTeam === team;
          return (
            <button
              key={team}
              type="button"
              data-testid={`time-padrao-${team}`}
              aria-pressed={on}
              disabled={!canManage || set.isPending}
              onClick={() => set.mutate(team)}
              className={`flex cursor-pointer flex-col gap-1 rounded-[20px] border p-4 text-left font-[inherit] text-[var(--text1)] disabled:cursor-not-allowed ${
                on
                  ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                  : "border-[var(--border-visible)] bg-transparent"
              }`}
            >
              <span className="font-medium">{t(`modelos.time.${team}`)}</span>
              <span className="text-sm text-[var(--text2)]">{t(`modelos.time.${team}.explica`)}</span>
            </button>
          );
        })}
      </div>
      <Failure error={set.error} />
    </div>
  );
}

function AgentModels({ overview, canManage }: { overview: ModelOverview; canManage: boolean }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const text = usePickText();
  const [all, setAll] = useState(false);
  const set = useMutation({
    mutationFn: (input: { agentId: string; model: string }) => api.agents.setModel(input),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["models"] });
      await client.invalidateQueries({ queryKey: ["agents"] });
    },
  });
  if (overview.agents.length === 0) return null;
  const shown = all ? overview.agents : overview.agents.slice(0, 8);
  return (
    <div className={card}>
      <h2 className="m-0 text-[22px] font-medium">{t("modelos.porAgente")}</h2>
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map((a) => (
          <li
            key={a.id}
            data-testid="modelo-agente"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] py-3 last:border-b-0"
          >
            <span className="min-w-0 flex-1 basis-60">
              <Link
                to="/agents/$id"
                params={{ id: a.id }}
                className="block truncate font-medium text-[var(--text1)] no-underline"
              >
                {a.name}
              </Link>
              <span className="block text-sm text-[var(--text2)]" data-testid="modelo-agente-atual">
                {text(a.pick)}
                {a.pick !== null && !a.pick.reasons.includes("demo")
                  ? ` · ${t("modelos.porTarefa", { custo: dollars(a.pick.taskCostUsd, locale) })}`
                  : ""}
              </span>
            </span>
            {canManage && (
              <ModelSelect
                compact
                testId="modelo-agente-escolha"
                value={a.model}
                teams={a.teams}
                disabled={set.isPending}
                onChange={(model) => set.mutate({ agentId: a.id, model })}
              />
            )}
          </li>
        ))}
      </ul>
      {overview.agents.length > shown.length && (
        <button type="button" className={`${secondary} self-start`} onClick={() => setAll(true)}>
          {t("agentes.time.todos", { n: String(overview.agents.length) })}
        </button>
      )}
      <Failure error={set.error} />
    </div>
  );
}

function Catalog({ overview }: { overview: ModelOverview }) {
  const { t, locale } = usePreferences();
  const vendor = (id: string) => overview.vendors.find((v) => v.id === id)?.name ?? id;
  const compact = (n: number) => formatNumber(n, locale, { notation: "compact" });
  const head = `${label} px-3 py-2 text-left font-medium text-[var(--text3)]`;
  return (
    <div className={card}>
      <h2 className="m-0 text-[22px] font-medium">{t("modelos.catalogo", { count: overview.catalog.length })}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("modelos.nota")}</p>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a tabela rola de lado no celular e precisa receber o foco do teclado */}
      <section tabIndex={0} aria-label={t("modelos.titulo.tabela")} className="-mx-3 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm" data-testid="modelos-catalogo">
          <thead>
            <tr>
              <th className={head}>{t("modelos.coluna.modelo")}</th>
              <th className={head}>{t("modelos.coluna.classe")}</th>
              <th className={head}>{t("modelos.coluna.indicado")}</th>
              <th className={`${head} text-right`}>{t("modelos.coluna.preco")}</th>
              <th className={`${head} text-right`}>{t("modelos.coluna.contexto")}</th>
            </tr>
          </thead>
          <tbody>
            {overview.catalog.map((m) => (
              <tr
                key={m.id}
                data-testid="modelo"
                data-available={m.available}
                className="border-t border-[var(--border)]"
              >
                <td className="px-3 py-2.5 align-top">
                  <span className="block font-medium">{m.name}</span>
                  <span className="block text-[var(--text2)]">
                    {vendor(m.vendor)}
                    {m.available ? ` · ${t("modelos.pronto")}` : ""}
                  </span>
                  {m.retention30d && (
                    <span className="block text-xs text-[var(--warning)]">{t("modelos.retencao")}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 align-top">{t(`modelos.classe.${m.class}`)}</td>
                <td className="px-3 py-2.5 align-top text-[var(--text2)]">
                  {m.fits.map((w) => t(`trabalho.${w}` as MessageKey)).join(", ")}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right align-top tabular-nums">
                  {m.source === null ? (
                    `${dollars(m.price.input, locale)} / ${dollars(m.price.output, locale)}`
                  ) : (
                    <a href={m.source} target="_blank" rel="noreferrer" className="text-[var(--text1)]">
                      {dollars(m.price.input, locale)} / {dollars(m.price.output, locale)}
                    </a>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right align-top tabular-nums">{compact(m.contextTokens)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
