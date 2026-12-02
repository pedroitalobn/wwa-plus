import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { Artifact, ArtifactVersion } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useRef, useState } from "react";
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

/** Artefatos de tipo (spec 121): versões, comentários por trecho que voltam ao agente e exportação para formatos de escritório. */
export function ArtifactsPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Artifacts />;
  return (
    <section className="flex flex-col gap-6" data-testid="artefatos">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("artefatos.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("artefatos.subtitulo")}</p>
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

function Artifacts() {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const list = useQuery({
    queryKey: ["artifacts", ...scope],
    queryFn: () => api.artifacts.list(),
    retry: false,
    refetchInterval: 2000,
  });
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const [chosen, setChosen] = useState<string | null>(null);
  const current = chosen ?? list.data?.[0]?.id ?? null;
  const nameOf = (id: string) => agents.data?.agents.find((a) => a.id === id)?.name ?? "";
  if (list.data?.length === 0) return <Plain text={t("artefatos.vazio")} />;
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <ul className="m-0 flex list-none flex-col gap-1 p-0 lg:w-80">
        {list.data?.map((a: Artifact) => (
          <li key={a.id}>
            <button
              type="button"
              data-testid="artefato-item"
              aria-pressed={current === a.id}
              onClick={() => setChosen(a.id)}
              className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-[14px] border-0 px-3 py-2 text-left text-[var(--text1)] ${
                current === a.id ? "bg-[var(--surface3)]" : "bg-transparent"
              }`}
            >
              <span className="truncate font-medium">{a.title}</span>
              <span className="text-xs text-[var(--text2)]">
                {t(`artefatos.tipo.${a.kind}` as MessageKey)} · v{a.currentVersion} · {nameOf(a.agentId)} ·{" "}
                {formatDate(a.updatedAt, locale)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="min-w-0 flex-1">{current !== null && <Viewer key={current} id={current} />}</div>
    </div>
  );
}

/** Desenho do tipo: títulos, listas e parágrafos; as linhas que mudaram em relação à versão anterior ficam marcadas. */
function Content({ version, previous }: { version: ArtifactVersion; previous: ArtifactVersion | undefined }) {
  const before = new Set((previous?.content ?? "").split("\n").map((l) => l.trim()));
  const lines = version.content.split("\n").filter((l) => l.trim() !== "");
  return (
    <div className="flex flex-col gap-2" data-testid="artefato-conteudo">
      {lines.map((raw, i) => {
        const line = raw.trim();
        const changed = previous !== undefined && !before.has(line);
        const mark = changed ? "rounded-[8px] bg-[var(--accent-subtle)] px-1" : "";
        const key = `${i}-${line.slice(0, 20)}`;
        const data = changed ? { "data-testid": "artefato-mudou" } : {};
        if (line.startsWith("# "))
          return (
            <h2 key={key} {...data} className={`m-0 text-2xl font-medium ${mark}`}>
              {line.slice(2)}
            </h2>
          );
        if (line.startsWith("## "))
          return (
            <h3 key={key} {...data} className={`m-0 mt-2 text-lg font-medium text-[var(--accent)] ${mark}`}>
              {line.slice(3)}
            </h3>
          );
        if (/^[-*]\s+/.test(line))
          return (
            <p key={key} {...data} className={`m-0 pl-4 ${mark}`}>
              • {line.replace(/^[-*]\s+/, "")}
            </p>
          );
        return (
          <p key={key} {...data} className={`m-0 ${mark}`}>
            {line}
          </p>
        );
      })}
    </div>
  );
}

function Viewer({ id }: { id: string }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const view = useQuery({
    queryKey: ["artifact", id],
    queryFn: () => api.artifacts.get({ id }),
    retry: false,
    refetchInterval: 1500,
  });
  const [picked, setPicked] = useState<number | null>(null);
  const [excerpt, setExcerpt] = useState("");
  const [body, setBody] = useState("");
  const area = useRef<HTMLDivElement>(null);
  const comment = useMutation({
    mutationFn: () => api.artifacts.comment({ id, excerpt, body }),
    onSuccess: async () => {
      setExcerpt("");
      setBody("");
      setPicked(null);
      await client.invalidateQueries({ queryKey: ["artifact", id] });
    },
  });
  const exporting = useMutation({
    mutationFn: (format: "pdf" | "pptx") => api.artifacts.export({ id, version: picked, format }),
    onSuccess: (file) => {
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      link.click();
      URL.revokeObjectURL(url);
    },
  });
  if (view.error) {
    return (
      <p role="alert" className="m-0 text-[var(--error)]">
        {t(errorKey(view.error))}
      </p>
    );
  }
  if (view.data === undefined) return null;
  const { artifact, versions, comments } = view.data;
  const shown = versions.find((v) => v.version === (picked ?? artifact.currentVersion)) ?? versions.at(-1);
  if (shown === undefined) return null;
  const previous = versions.find((v) => v.version === shown.version - 1);
  // Selecionar um trecho do conteúdo preenche o campo do comentário.
  const takeSelection = () => {
    const text = window.getSelection()?.toString().trim() ?? "";
    if (text !== "" && area.current?.contains(window.getSelection()?.anchorNode ?? null))
      setExcerpt(text.slice(0, 1000));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (excerpt.trim() !== "" && body.trim() !== "") comment.mutate();
  };
  return (
    <div className="flex flex-col gap-4" data-testid="artefato-aberto">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 flex-1 text-xl font-medium">{artifact.title}</h2>
          {artifact.exports.map((format) => (
            <button
              key={format}
              type="button"
              data-testid={`exportar-${format}`}
              className={secondary}
              disabled={exporting.isPending}
              onClick={() => exporting.mutate(format)}
            >
              {t(`artefatos.exportar.${format}` as MessageKey)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label={t("artefatos.versoes")}>
          {versions.map((v) => (
            <button
              key={v.version}
              type="button"
              role="tab"
              aria-selected={v.version === shown.version}
              data-testid="artefato-versao"
              onClick={() => setPicked(v.version)}
              className={`h-8 cursor-pointer rounded-full border-0 px-3 text-sm ${
                v.version === shown.version
                  ? "bg-[var(--surface3)] text-[var(--text1)]"
                  : "bg-transparent text-[var(--text2)]"
              }`}
            >
              v{v.version}
            </button>
          ))}
        </div>
        <p className="m-0 text-xs text-[var(--text3)]" data-testid="artefato-autoria">
          {t(`artefatos.autor.${shown.authorKind}` as MessageKey)} · {formatDate(shown.createdAt, locale)}
          {shown.note !== null ? ` · ${shown.note}` : ""}
        </p>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a seleção de texto é só um atalho para preencher o trecho abaixo */}
        <div ref={area} onMouseUp={takeSelection} className="rounded-[20px] bg-[var(--surface2)] p-5">
          <Content version={shown} previous={previous} />
        </div>
        {exporting.error && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(errorKey(exporting.error))}
          </p>
        )}
      </div>
      <form onSubmit={submit} className={card}>
        <h3 className="m-0 text-lg font-medium">{t("artefatos.comentar")}</h3>
        <p className="m-0 text-sm text-[var(--text2)]">{t("artefatos.comentarDica")}</p>
        <input
          data-testid="comentario-trecho"
          aria-label={t("artefatos.trecho")}
          placeholder={t("artefatos.trecho")}
          className={input}
          maxLength={1000}
          value={excerpt}
          onChange={(e) => setExcerpt(e.target.value)}
        />
        <textarea
          data-testid="comentario-texto"
          aria-label={t("artefatos.comentario")}
          placeholder={t("artefatos.comentario")}
          className={`${input} min-h-20`}
          maxLength={2000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <button type="submit" data-testid="comentario-enviar" className={primary} disabled={comment.isPending}>
          {t("artefatos.pedirAjuste")}
        </button>
        {comment.error && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(errorKey(comment.error))}
          </p>
        )}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {comments.map((c) => (
            <li
              key={c.id}
              data-testid="comentario"
              data-status={c.status}
              className="flex flex-col gap-1 rounded-[14px] bg-[var(--surface2)] px-4 py-3 text-sm"
            >
              <span className="text-[var(--text2)]">«{c.excerpt}»</span>
              <span>{c.body}</span>
              <span className="text-xs text-[var(--text3)]" data-testid="comentario-estado">
                {c.status === "applied" && c.appliedVersion !== null
                  ? t("artefatos.aplicado", { n: c.appliedVersion })
                  : t("artefatos.aguardando")}
              </span>
            </li>
          ))}
        </ul>
      </form>
    </div>
  );
}
