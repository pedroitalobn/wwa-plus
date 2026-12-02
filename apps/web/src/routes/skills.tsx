import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatNumber, type MessageKey } from "@wwa/i18n";
import type { SearchHit, SkillCard } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 shrink-0 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const chip = "rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs";

/** Skills (specs 148 e 149): uma busca só, adicionar por link ou arquivo, cartão da skill, ativar em agentes e o Batedor. */
export function SkillsPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Skills canManage={can("agents.manage")} />;
  return (
    <section className="flex flex-col gap-6" data-testid="skills">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("skills.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("skills.subtitulo")}</p>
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

function Failure({ error }: { error: unknown }) {
  const { t } = usePreferences();
  if (!error) return null;
  return (
    <p role="alert" className="m-0 text-[var(--error)]">
      {t(errorKey(error))}
    </p>
  );
}

function Skills({ canManage }: { canManage: boolean }) {
  const { t } = usePreferences();
  const selection = useSelection();
  const client = useQueryClient();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const skills = useQuery({ queryKey: ["skills", ...scope], queryFn: () => api.skills.list(), retry: false });
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const refresh = () => client.invalidateQueries({ queryKey: ["skills"] });
  const [url, setUrl] = useState("");
  const [scoutQuery, setScoutQuery] = useState("");
  const [candidates, setCandidates] = useState<string[]>([]);
  const link = useMutation({
    mutationFn: () => api.skills.importLink({ url }),
    onSuccess: async () => {
      setUrl("");
      await refresh();
    },
  });
  const file = useMutation({
    mutationFn: (f: { fileName: string; content: string }) => api.skills.importFile(f),
    onSuccess: refresh,
  });
  const ask = useMutation({
    mutationFn: () => api.skills.scout({ query: scoutQuery }),
    onSuccess: async (found) => {
      setCandidates(found.map((s) => s.id));
      await refresh();
    },
  });
  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    if (chosen === undefined) return;
    file.mutate({ fileName: chosen.name, content: await chosen.text() });
    event.target.value = "";
  };
  const all = skills.data ?? [];
  const market = all.filter((s) => s.status !== "ready" && s.sourceKind === "scout");
  const company = all.filter((s) => !(s.status !== "ready" && s.sourceKind === "scout"));
  return (
    <>
      <Search />
      {canManage && (
        <div className="grid gap-4 md:grid-cols-2">
          <form
            className={card}
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (url.trim() !== "") link.mutate();
            }}
          >
            <h2 className="m-0 text-xl font-medium">{t("skills.adicionar")}</h2>
            <p className="m-0 text-sm text-[var(--text2)]">{t("skills.adicionarDica")}</p>
            <div className="flex gap-2">
              <input
                data-testid="skill-link"
                aria-label={t("skills.link")}
                placeholder={t("skills.link")}
                className={input}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <button type="submit" data-testid="skill-importar" className={primary} disabled={link.isPending}>
                {t("skills.importar")}
              </button>
            </div>
            <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
              {t("skills.arquivo")}
              <input data-testid="skill-arquivo" type="file" accept=".md,.markdown,.txt" onChange={onFile} />
            </label>
            <Failure error={link.error ?? file.error} />
          </form>
          <form
            className={card}
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (scoutQuery.trim().length >= 3) ask.mutate();
            }}
          >
            <h2 className="m-0 text-xl font-medium">{t("skills.batedor")}</h2>
            <p className="m-0 text-sm text-[var(--text2)]">{t("skills.batedorDica")}</p>
            <div className="flex gap-2">
              <input
                data-testid="scout-pedido"
                aria-label={t("skills.batedor")}
                placeholder={t("skills.batedorExemplo")}
                className={input}
                value={scoutQuery}
                onChange={(e) => setScoutQuery(e.target.value)}
              />
              <button type="submit" data-testid="scout-buscar" className={primary} disabled={ask.isPending}>
                {t(ask.isPending ? "skills.batedorBuscando" : "skills.batedorBuscar")}
              </button>
            </div>
            {ask.data !== undefined && (
              <p role="status" className="m-0 text-sm" data-testid="scout-resultado">
                {t("skills.batedorAchou", { n: ask.data.length })}
              </p>
            )}
            <Failure error={ask.error} />
          </form>
        </div>
      )}
      {market.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="m-0 text-xl font-medium">{t("skills.mercado")}</h2>
          {market.map((s) => (
            <Card
              key={s.id}
              skill={s}
              agents={agents.data?.agents ?? []}
              canManage={canManage}
              onChange={refresh}
              fresh={candidates.includes(s.id)}
            />
          ))}
        </div>
      )}
      <div className="flex flex-col gap-3">
        <h2 className="m-0 text-xl font-medium">{t("skills.daEmpresa")}</h2>
        {company.length === 0 && <Plain text={t("skills.vazio")} />}
        {company.map((s) => (
          <Card
            key={s.id}
            skill={s}
            agents={agents.data?.agents ?? []}
            canManage={canManage}
            onChange={refresh}
            fresh={false}
          />
        ))}
      </div>
    </>
  );
}

function Search() {
  const { t } = usePreferences();
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const result = useQuery({
    queryKey: ["skills-search", asked],
    queryFn: () => api.skills.search({ query: asked }),
    enabled: asked.trim().length >= 3,
    retry: false,
  });
  const group = (key: "company" | "gallery" | "market", hits: SearchHit[]) =>
    hits.length > 0 && (
      <div className="flex flex-col gap-1" data-testid={`busca-${key}`}>
        <h3 className="m-0 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text3)]">
          {t(`skills.origem.${key}` as MessageKey)}
        </h3>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {hits.slice(0, 8).map((h) => (
            <li
              key={`${h.kind}-${h.id}`}
              data-testid="busca-resultado"
              className="flex flex-wrap items-center gap-2 text-sm"
            >
              <span className={chip}>{t(`skills.tipo.${h.kind}` as MessageKey)}</span>
              <span className="font-medium">{h.title}</span>
              <span className={chip}>{t(`skills.selo.${h.badge}` as MessageKey)}</span>
              <span className="truncate text-[var(--text2)]">{h.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <form
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        setAsked(query);
      }}
    >
      <div className="flex gap-2">
        <input
          data-testid="busca-unica"
          aria-label={t("skills.buscar")}
          placeholder={t("skills.buscarExemplo")}
          className={input}
          maxLength={300}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" data-testid="busca-enviar" className={primary}>
          {t("skills.buscar")}
        </button>
      </div>
      {result.data !== undefined && (
        <>
          {group("company", result.data.company)}
          {group("gallery", result.data.gallery)}
          {group("market", result.data.market)}
          {result.data.company.length + result.data.gallery.length + result.data.market.length === 0 && (
            <p className="m-0 text-sm text-[var(--text2)]">{t("skills.nadaAchado")}</p>
          )}
        </>
      )}
    </form>
  );
}

function Card({
  skill,
  agents,
  canManage,
  onChange,
  fresh,
}: {
  skill: SkillCard;
  agents: { id: string; name: string }[];
  canManage: boolean;
  onChange: () => unknown;
  fresh: boolean;
}) {
  const { t, locale } = usePreferences();
  const [agentId, setAgentId] = useState("");
  const toggle = useMutation({
    mutationFn: (v: { agentId: string; enabled: boolean }) => api.skills.setAgent({ ...v, skillId: skill.id }),
    onSuccess: onChange,
  });
  const remove = useMutation({ mutationFn: () => api.skills.remove({ id: skill.id }), onSuccess: onChange });
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? "";
  const unverified = skill.badge === "scout" || skill.badge === "community";
  return (
    <article
      className={`${card} ${fresh ? "border-[var(--accent)]" : ""}`}
      data-testid="skill-cartao"
      data-status={skill.status}
      data-skill={skill.id}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 text-lg font-medium">{skill.name}</h3>
        <span className={chip} data-testid="skill-selo">
          {t(`skills.selo.${skill.badge}` as MessageKey)}
        </span>
        {unverified && skill.status !== "blocked" && (
          <span
            className="rounded-full bg-[var(--warning-bg)] px-2 py-0.5 text-xs text-[var(--warning)]"
            data-testid="skill-nao-verificada"
          >
            {t("skills.naoVerificada")}
          </span>
        )}
        {skill.status === "blocked" && (
          <span
            className="rounded-full bg-[var(--error-bg)] px-2 py-0.5 text-xs text-[var(--error)]"
            data-testid="skill-bloqueada"
          >
            {t("skills.bloqueada")}
          </span>
        )}
      </div>
      {skill.description !== "" && <p className="m-0 text-sm">{skill.description}</p>}
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-[var(--text3)]">{t("skills.origem")}</dt>
        <dd className="m-0" data-testid="skill-origem">
          {t(`skills.fonte.${skill.sourceKind}` as MessageKey)}
          {skill.author !== null ? ` · ${t("skills.autor", { autor: skill.author })}` : ""}
          {skill.sourceUrl !== null && (
            <span className="block truncate text-xs text-[var(--text3)]">{skill.sourceUrl}</span>
          )}
        </dd>
        <dt className="text-[var(--text3)]">{t("skills.licenca")}</dt>
        <dd className="m-0" data-testid="skill-licenca">
          {skill.license ?? t("skills.semLicenca")} · {t(skill.licenseOk ? "skills.licencaOk" : "skills.licencaNao")}
        </dd>
        <dt className="text-[var(--text3)]">{t("skills.seguranca")}</dt>
        <dd className="m-0" data-testid="skill-seguranca">
          {skill.findings.length === 0
            ? t("skills.segurancaOk")
            : skill.findings.map((f) => t(`skills.achado.${f}` as MessageKey)).join(", ")}
        </dd>
        <dt className="text-[var(--text3)]">{t("skills.custo")}</dt>
        <dd className="m-0" data-testid="skill-custo">
          {t("skills.tokens", { n: formatNumber(skill.contextTokens, locale) })}
        </dd>
        {skill.tools.length > 0 && (
          <>
            <dt className="text-[var(--text3)]">{t("skills.ferramentas")}</dt>
            <dd className="m-0 flex flex-wrap gap-1" data-testid="skill-ferramentas">
              {skill.tools.map((tool) => (
                <span key={tool.name} className={chip}>
                  {tool.name} ·{" "}
                  {tool.undo === null ? t("skills.ferramentaFalta") : t(`conexoes.desfazer.${tool.undo}` as MessageKey)}
                </span>
              ))}
            </dd>
          </>
        )}
        <dt className="text-[var(--text3)]">{t("skills.ativaEm")}</dt>
        <dd className="m-0 flex flex-wrap gap-2" data-testid="skill-agentes">
          {skill.agentIds.length === 0 && <span className="text-[var(--text2)]">{t("skills.nenhumAgente")}</span>}
          {skill.agentIds.map((id) => (
            <span key={id} className={`${chip} flex items-center gap-1`}>
              {nameOf(id)}
              {canManage && (
                <button
                  type="button"
                  data-testid="skill-desativar"
                  aria-label={t("skills.desativar")}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[var(--text3)]"
                  onClick={() => toggle.mutate({ agentId: id, enabled: false })}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </dd>
      </dl>
      {canManage && skill.status !== "blocked" && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const target = agentId === "" ? agents[0]?.id : agentId;
            if (target !== undefined) toggle.mutate({ agentId: target, enabled: true });
          }}
        >
          <select
            data-testid="skill-agente"
            aria-label={t("skills.agente")}
            className={`${input} max-w-64`}
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button type="submit" data-testid="skill-ativar" className={primary} disabled={agents.length === 0}>
            {t(skill.status === "candidate" ? "skills.adicionarAoAgente" : "skills.ativar")}
          </button>
          <button type="button" data-testid="skill-remover" className={secondary} onClick={() => remove.mutate()}>
            {t("tabelas.apagar")}
          </button>
        </form>
      )}
      <Failure error={toggle.error ?? remove.error} />
    </article>
  );
}
