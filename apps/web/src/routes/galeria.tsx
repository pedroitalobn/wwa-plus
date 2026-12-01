import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDate, type Locale, type MessageKey } from "@wwa/i18n";
import type { GalleryItem, GalleryReceipt } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const primary =
  "h-8 shrink-0 cursor-pointer rounded-full border-0 bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] disabled:opacity-50";

/** Áreas do time base no MVP (doc 26). */
const AREAS = ["atendimento", "comercial", "vendas", "marketing", "financas", "administrativo", "rh"] as const;

/** Texto do catálogo no idioma da pessoa, com o português como reserva. */
const pick = (text: Readonly<Record<string, string>>, locale: Locale) => text[locale] ?? text["pt-BR"] ?? "";

/** Galeria (spec 137): procurar por área, experimentar sem instalar (execuções gravadas) e replicar com recibo. */
export function GalleryPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();

  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Gallery canInstall={can("agents.manage")} />;

  return (
    <section className="flex flex-col gap-6" data-testid="galeria">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("galeria.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("galeria.subtitulo")}</p>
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

function Gallery({ canInstall }: { canInstall: boolean }) {
  const { t } = usePreferences();
  const selection = useSelection();
  const [area, setArea] = useState("");
  const [query, setQuery] = useState("");
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const items = useQuery({
    queryKey: ["gallery", area, query, ...scope],
    queryFn: () => api.gallery.list({ area: area === "" ? null : area, query: query.trim() === "" ? null : query }),
    retry: false,
  });

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("galeria.area")}
          <select
            data-testid="galeria-area"
            className={`${input} w-auto`}
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            <option value="">{t("galeria.todas")}</option>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {t(`area.${a}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm text-[var(--text2)]">
          {t("galeria.busca")}
          <input
            data-testid="galeria-busca"
            className={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {items.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(items.error))}
        </p>
      )}
      {items.data?.length === 0 && <Plain text={t("galeria.vazio")} />}
      <div className="grid gap-4 md:grid-cols-2">
        {items.data?.map((item) => (
          <Item key={item.id} item={item} canInstall={canInstall} />
        ))}
      </div>
    </>
  );
}

function Item({ item, canInstall }: { item: GalleryItem; canInstall: boolean }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const [trying, setTrying] = useState(false);
  const [receipt, setReceipt] = useState<GalleryReceipt | null>(null);
  const latest = item.latest;
  const title = pick(item.title, locale);
  const install = useMutation({
    mutationFn: () => api.gallery.install({ versionId: latest?.id ?? "", name: title }),
    onSuccess: async (r) => {
      setReceipt(r.receipt);
      await client.invalidateQueries({ queryKey: ["agents"] });
    },
  });
  if (latest === null) return null;
  const runs = latest.recordedRuns[locale] ?? latest.recordedRuns["pt-BR"] ?? [];

  return (
    <article data-testid="galeria-item" className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-xl font-medium">{title}</h2>
        <span data-testid="galeria-item-area" className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs">
          {t(`area.${item.area}` as MessageKey)}
        </span>
      </div>
      <p className="m-0 text-[var(--text2)]">{pick(item.summary, locale)}</p>
      <span data-testid="galeria-versao" className="text-xs text-[var(--text3)]">
        {t("galeria.versao", {
          versao: latest.version,
          revisor: latest.reviewedBy ?? "",
          data: latest.reviewedAt === null ? "" : formatDate(latest.reviewedAt, locale, { dateStyle: "medium" }),
        })}
      </span>
      <span className="text-xs text-[var(--text3)]">{pick(latest.changelog, locale)}</span>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="galeria-experimentar"
          className={secondary}
          onClick={() => setTrying(!trying)}
        >
          {t("galeria.experimentar")}
        </button>
        {canInstall && receipt === null && (
          <button
            type="button"
            data-testid="galeria-replicar"
            className={primary}
            disabled={install.isPending}
            onClick={() => install.mutate()}
          >
            {t("galeria.replicar")}
          </button>
        )}
      </div>
      {trying && (
        <div
          data-testid="galeria-execucoes"
          className="flex flex-col gap-2 rounded-[14px] bg-[var(--surface2)] px-4 py-3"
        >
          <span className="text-xs text-[var(--text3)]">{t("galeria.gravadas")}</span>
          {runs.map((run) => (
            <div key={run.input} className="flex flex-col gap-1 text-sm">
              <span>
                <strong>{t("galeria.pedido")}</strong> {run.input}
              </span>
              <ol className="m-0 pl-5 text-xs text-[var(--text2)]">
                {run.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <span data-testid="galeria-resposta">
                <strong>{t("galeria.resposta")}</strong> {run.output}
              </span>
            </div>
          ))}
        </div>
      )}
      {install.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(install.error))}
        </p>
      )}
      {receipt !== null && (
        <div
          data-testid="galeria-recibo"
          className="flex flex-col gap-1 rounded-[14px] bg-[var(--surface2)] px-4 py-3 text-sm"
        >
          <strong>{t("galeria.recibo")}</strong>
          <span>{t("galeria.recibo.agente", { agente: title, versao: receipt.version })}</span>
          <span data-testid="galeria-recibo-impressao" className="break-all text-xs text-[var(--text3)]">
            {t("galeria.recibo.impressao", { hash: receipt.packageHash })}
          </span>
          <span className="text-xs text-[var(--text2)]">
            {t("galeria.recibo.ferramentas", {
              lista:
                receipt.permissions.length === 0
                  ? t("galeria.recibo.nenhuma")
                  : receipt.permissions
                      .map((p) => `${p.tool} (${t(`conexoes.desfazer.${p.undo}` as MessageKey)})`)
                      .join(", "),
            })}
          </span>
          <span className="text-xs text-[var(--text3)]">
            {t("galeria.recibo.quando", { data: formatDate(receipt.installedAt, locale) })}
          </span>
          <Link to="/agentes" data-testid="galeria-ver-agente" className="text-[var(--accent)]">
            {t("galeria.verAgente")}
          </Link>
        </div>
      )}
    </article>
  );
}
