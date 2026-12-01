import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Area } from "@wwa/agents-render";
import type { MessageKey } from "@wwa/i18n";
import type { CompanyProfile, Suggestions } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { AgentAvatar } from "../agent-avatar.tsx";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { errorKey } from "../errors.ts";
import { updateSelection, useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 shrink-0 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-10 shrink-0 cursor-pointer self-start rounded-full border border-[var(--border-visible)] bg-transparent px-5 text-[var(--text1)] disabled:opacity-50";

/**
 * Onboarding com site e CNPJ (spec 105): a pessoa informa o site e o CNPJ, vê o que deu para ler da empresa, as áreas sugeridas (cada
 * uma com a forma e a cor do agente e o motivo) e as conexões sugeridas; escolhe as áreas, cria a organização e o time nasce com elas.
 */
export function NewOrganizationPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const identified = selection.devUserId !== undefined || (session.data ?? null) !== null;
  return (
    <section className="flex flex-col gap-6" data-testid="nova-organizacao">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("onboarding.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("onboarding.subtitulo")}</p>
      </div>
      {identified ? (
        <Wizard />
      ) : (
        <p role="status" className={`m-0 ${card} text-[var(--text2)]`}>
          {t("workspace.semIdentidade")}
        </p>
      )}
    </section>
  );
}

type Reason = Suggestions["areas"][number]["reasons"][number];

function Wizard() {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const [website, setWebsite] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  // Motivos agrupados: um "CNAE" com os códigos (a descrição está no perfil) e um "o site mostra" com todos os sinais.
  const list = (items: string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  const reasons = (all: readonly Reason[]) => {
    const of = (code: string) => all.filter((r) => r.code === code).map((r) => r.detail);
    const parts: string[] = [];
    if (of("sempre").length > 0) parts.push(t("onboarding.motivo.sempre"));
    if (of("padrao").length > 0) parts.push(t("onboarding.motivo.padrao"));
    const cnaes = of("cnae").map((d) => d.split(" · ")[0] ?? d);
    if (cnaes.length > 0) parts.push(t("onboarding.motivo.cnae", { detalhe: list(cnaes) }));
    for (const size of of("porte")) parts.push(t("onboarding.motivo.porte", { detalhe: size }));
    const signals = of("site").map((d) => t(`onboarding.sinal.${d}` as MessageKey));
    if (signals.length > 0) parts.push(t("onboarding.motivo.site", { sinal: list(signals) }));
    for (const area of of("area")) parts.push(t("onboarding.motivo.area", { area: t(`area.${area}` as MessageKey) }));
    return parts.join(" · ");
  };
  const company = () => ({ website: website.trim() || null, cnpj: cnpj.trim() || null });
  const preview = useMutation({
    mutationFn: () => api.onboarding.preview(company()),
    onSuccess: (r) => {
      setChosen(new Set(r.suggestions.areas.map((a) => a.area)));
      if (name.trim() === "") setName(r.profile.name);
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      const created = await api.onboarding.create({ ...company(), name: name.trim() || null, country: "BR" });
      // Primeiro o alcance novo (senão a barra de contexto acha o workspace desconhecido e volta ao primeiro); depois a seleção, que o
      // SDK lê a cada pedido: ativar as áreas já cai no workspace novo.
      await client.refetchQueries({ queryKey: ["tenancy"] });
      updateSelection({ workspaceId: created.workspaceId, environment: "live" });
      const agents = await api.onboarding.activate({ areas: [...chosen] as Area[] });
      return { created, agents };
    },
  });
  const read = (event: FormEvent) => {
    event.preventDefault();
    if (website.trim() !== "" || cnpj.trim() !== "") preview.mutate();
  };
  const toggle = (area: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(area)) next.delete(area);
      else next.add(area);
      return next;
    });

  if (create.data !== undefined) {
    return (
      <div className={card} data-testid="onboarding-pronto">
        <h2 className="m-0 text-xl font-medium">{t("onboarding.pronto", { nome: create.data.created.name })}</h2>
        <p className="m-0 text-[var(--text2)]">{t("onboarding.prontoDica", { n: create.data.agents.length })}</p>
        <Link
          to="/agentes"
          data-testid="onboarding-ver-time"
          className={`${primary} inline-flex items-center no-underline`}
        >
          {t("onboarding.verTime")}
        </Link>
      </div>
    );
  }

  const data = preview.data;
  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={read} className={card}>
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("onboarding.site")}
          <input
            data-testid="onboarding-site"
            className={input}
            maxLength={300}
            inputMode="url"
            placeholder={t("onboarding.sitePlaceholder")}
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("onboarding.cnpj")}
          <input
            data-testid="onboarding-cnpj"
            className={input}
            maxLength={20}
            inputMode="numeric"
            placeholder={t("onboarding.cnpjPlaceholder")}
            value={cnpj}
            onChange={(e) => setCnpj(e.target.value)}
          />
        </label>
        <button
          type="submit"
          data-testid="onboarding-ler"
          className={data === undefined ? primary : secondary}
          disabled={preview.isPending}
        >
          {preview.isPending ? t("onboarding.lendo") : t("onboarding.ler")}
        </button>
        {preview.error && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(errorKey(preview.error))}
          </p>
        )}
      </form>

      {data !== undefined && <ProfileCard profile={data.profile} />}

      {data !== undefined && (
        <div className={card} data-testid="onboarding-areas">
          <h2 className="m-0 text-xl font-medium">{t("onboarding.areas")}</h2>
          <p className="m-0 text-sm text-[var(--text2)]">{t("onboarding.areasDica")}</p>
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {data.suggestions.areas.map((s) => (
              <li key={s.area}>
                <label
                  data-testid="onboarding-area"
                  data-area={s.area}
                  className="flex cursor-pointer items-center gap-3 rounded-[20px] bg-[var(--surface2)] p-3"
                >
                  <input
                    type="checkbox"
                    checked={chosen.has(s.area)}
                    onChange={() => toggle(s.area)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <AgentAvatar
                    area={s.area as Area}
                    expression="feliz"
                    label={t(`area.${s.area}` as MessageKey)}
                    size={48}
                    still
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{t(`area.${s.area}` as MessageKey)}</span>
                    <span className="text-xs text-[var(--text2)]" data-testid="onboarding-motivo">
                      {reasons(s.reasons)}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data !== undefined && (
        <div className={card} data-testid="onboarding-conexoes">
          <h2 className="m-0 text-xl font-medium">{t("onboarding.conexoes")}</h2>
          <p className="m-0 text-sm text-[var(--text2)]">{t("onboarding.conexoesDica")}</p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {data.suggestions.connections.map((c) => (
              <li
                key={c.key}
                data-testid="onboarding-conexao"
                data-key={c.key}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-[14px] px-3 py-2"
              >
                <span className="font-medium">{t(`onboarding.conexao.${c.key}` as MessageKey)}</span>
                <span className="text-xs text-[var(--text2)]">{reasons(c.reasons)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data !== undefined && (
        <div className={card}>
          <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
            {t("onboarding.nome")}
            <input
              data-testid="onboarding-nome"
              className={input}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button
            type="button"
            data-testid="onboarding-criar"
            className={primary}
            disabled={create.isPending || chosen.size === 0 || name.trim() === ""}
            onClick={() => create.mutate()}
          >
            {t("onboarding.criar", { n: chosen.size })}
          </button>
          {create.error && (
            <p role="alert" className="m-0 text-[var(--error)]">
              {t(errorKey(create.error))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ProfileCard({ profile }: { profile: CompanyProfile }) {
  const { t } = usePreferences();
  const company = profile.company;
  const rows: [MessageKey, string | null][] = [
    ["onboarding.razaoSocial", company?.legalName ?? null],
    ["onboarding.atividade", company?.cnae ? `${company.cnae.code} · ${company.cnae.description}` : null],
    ["onboarding.porte", company?.size ? t(`onboarding.porte.${company.size}` as MessageKey) : null],
    ["onboarding.local", company?.city ? `${company.city}${company.state ? ` · ${company.state}` : ""}` : null],
    ["onboarding.situacao", company?.status ?? null],
    ["onboarding.siteLido", profile.site?.title ?? null],
  ];
  return (
    <div className={card} data-testid="onboarding-perfil">
      <h2 className="m-0 text-xl font-medium" data-testid="onboarding-perfil-nome">
        {profile.name}
      </h2>
      {profile.site?.description && <p className="m-0 text-[var(--text2)]">{profile.site.description}</p>}
      {company === null && profile.cnpj !== null && (
        <p role="status" className="m-0 text-sm text-[var(--warning)]">
          {t("onboarding.cnpjSemDados")}
        </p>
      )}
      <dl className="m-0 grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
        {rows
          .filter(([, value]) => value !== null)
          .map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-sm text-[var(--text3)]">{t(key)}</dt>
              <dd className="m-0">{value}</dd>
            </div>
          ))}
      </dl>
      {(profile.site?.signals.length ?? 0) > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" data-testid="onboarding-sinais">
          {profile.site?.signals.map((s) => (
            <li key={s} className="rounded-full bg-[var(--surface2)] px-3 py-1 text-sm">
              {t(`onboarding.sinal.${s}` as MessageKey)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
