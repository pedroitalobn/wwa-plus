import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { AuditEntry } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { useReach, workspacesOf } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

type Tab = "notes" | "audit";

const card = "rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";

const KNOWN_ACTIONS = [
  "note.created",
  "note.updated",
  "note.deleted",
  "agent.created",
  "run.started",
  "run.cancel_requested",
  "run.escalated",
  "approval.requested",
  "approval.granted",
  "approval.refused",
  "action.executed",
  "conversation.created",
  "conversation.taken",
  "conversation.released",
  "mcp.connected",
  "mcp.authorized",
  "mcp.tools_quarantined",
  "mcp.tool_accepted",
  "member.offboarded",
  "gallery.installed",
  "table.created",
  "table.column_added",
  "table.access_changed",
  "table.row_inserted",
  "table.row_updated",
  "table.row_deleted",
  "agent_defaults.updated",
  "agent.budget_changed",
  "agent.model_changed",
  "agent.connections_changed",
  "model_vendor.connected",
  "model_vendor.disconnected",
  "memory.saved",
  "memory.added",
  "memory.corrected",
  "memory.deleted",
  "memory.forgotten",
  "map.entity_added",
  "map.fact_added",
  "map.link_added",
  "map.proposed",
  "map.proposal_accepted",
  "map.proposal_rejected",
  "roi.baseline_set",
  "routine.created",
  "routine.paused",
  "routine.resumed",
  "routine.deleted",
  "routine.run_now",
  "routine.fired",
  "file.saved",
  "file.deleted",
  "skill.added",
  "skill.enabled",
  "skill.disabled",
  "skill.removed",
  "artifact.version_created",
  "artifact.commented",
  "artifact.exported",
  "mini_app.version_created",
  "mini_app.capabilities_approved",
  "mini_app.publication_requested",
  "mini_app.publication_active",
  "mini_app.publication_rejected",
  "mini_app.publication_revoked",
] as const;
const auditKey = (action: string): MessageKey | null =>
  (KNOWN_ACTIONS as readonly string[]).includes(action) ? (`auditoria.${action}` as MessageKey) : null;

/** Tela do workspace: anotações (recurso de exemplo do tenancy) e auditoria do ambiente atual. */
export function WorkspacePage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const reach = useReach();
  const session = useSession();
  const [chosen, setTab] = useState<Tab>("notes");
  const workspace = workspacesOf(reach.data).find((w) => w.id === selection.workspaceId);
  const { ready, can } = usePermissions();
  const tabs = (["notes", "audit"] as const).filter((o) => can(o === "notes" ? "notes.read" : "audit.read"));
  const tab = tabs.includes(chosen) ? chosen : tabs[0];

  let body: React.ReactNode;
  if (selection.devUserId === undefined && session.data === null) body = <Notice text={t("workspace.semIdentidade")} />;
  else if (reach.isError) body = <Notice text={t(errorKey(reach.error))} tone="error" />;
  else if (reach.data !== undefined && workspacesOf(reach.data).length === 0)
    body = (
      <>
        <Notice text={t("workspace.semWorkspace")} />
        <Link to="/new-organization" data-testid="criar-organizacao" className="self-start text-[var(--accent)]">
          {t("workspace.criarOrganizacao")}
        </Link>
      </>
    );
  else if (workspace === undefined || !ready) body = null;
  else if (tab === undefined) body = <Notice text={t("erro.semPermissao")} />;
  else
    body = (
      <>
        {selection.environment === "test" && (
          <p
            data-testid="test-banner"
            className="m-0 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-[var(--warning)]"
          >
            {t("workspace.avisoTeste")}
          </p>
        )}
        <div role="tablist" className="flex gap-2">
          {tabs.map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={tab === option}
              data-testid={`tab-${option}`}
              onClick={() => setTab(option)}
              className={`h-9 cursor-pointer rounded-full border-0 px-4 text-sm font-medium ${
                tab === option ? "bg-[var(--surface2)] text-[var(--text1)]" : "bg-transparent text-[var(--text2)]"
              }`}
            >
              {t(option === "notes" ? "workspace.aba.anotacoes" : "workspace.aba.auditoria")}
            </button>
          ))}
        </div>
        {tab === "notes" ? <Notes canWrite={can("notes.write")} /> : <Audit />}
      </>
    );

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("workspace.titulo")} />
        </h1>
        {workspace && (
          <p data-testid="workspace-name" className="m-0 text-[var(--text2)]">
            {workspace.organization.name} · {workspace.name}
          </p>
        )}
      </div>
      {body}
    </section>
  );
}

function Notice({ text, tone }: { text: string; tone?: "error" }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`m-0 ${card} ${tone === "error" ? "text-[var(--error)]" : "text-[var(--text2)]"}`}
    >
      {text}
    </p>
  );
}

function useScopeKey() {
  const s = useSelection();
  return [s.devUserId, s.workspaceId, s.environment] as const;
}

function Notes({ canWrite }: { canWrite: boolean }) {
  const { t, locale } = usePreferences();
  const scope = useScopeKey();
  const client = useQueryClient();
  const notes = useQuery({ queryKey: ["notes", ...scope], queryFn: () => api.notes.list(), retry: false });
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const refresh = () =>
    client.invalidateQueries({ queryKey: ["notes"] }).then(() => client.invalidateQueries({ queryKey: ["audit"] }));
  const create = useMutation({
    mutationFn: () => api.notes.create({ title, body: text }),
    onSuccess: async () => {
      setTitle("");
      setText("");
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.notes.remove({ id }), onSuccess: refresh });
  const failure = create.error ?? remove.error ?? notes.error;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() !== "") create.mutate();
  };

  return (
    <div className="flex flex-col gap-4">
      {canWrite && (
        <form onSubmit={submit} className={`flex flex-col gap-3 ${card}`}>
          <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
            {t("notas.titulo")}
            <input
              data-testid="note-title"
              className={input}
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
            {t("notas.corpo")}
            <textarea
              data-testid="note-body"
              className={input}
              rows={3}
              maxLength={10000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <button
            type="submit"
            data-testid="note-create"
            disabled={create.isPending || title.trim() === ""}
            className="h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("notas.criar")}
          </button>
        </form>
      )}

      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}

      {notes.data && notes.data.length === 0 && <p className="m-0 text-[var(--text2)]">{t("notas.vazio")}</p>}
      <ul data-testid="notes" className="m-0 flex list-none flex-col gap-2 p-0">
        {notes.data?.map((note) => (
          <li
            key={note.id}
            data-testid="note"
            className="flex items-start justify-between gap-4 rounded-[14px] bg-[var(--surface2)] px-4 py-3"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">{note.title}</span>
              {note.body !== "" && <span className="whitespace-pre-wrap text-[var(--text2)]">{note.body}</span>}
              <span className="text-xs text-[var(--text3)]">
                {t("notas.criadaEm", { data: formatDate(note.createdAt, locale) })}
              </span>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => remove.mutate(note.id)}
                className="h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)]"
              >
                {t("notas.apagar")}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Audit() {
  const { t, locale } = usePreferences();
  const scope = useScopeKey();
  const audit = useQuery({ queryKey: ["audit", ...scope], queryFn: () => api.audit.list({ limit: 50 }), retry: false });
  const label = (entry: AuditEntry) => {
    const key = auditKey(entry.action);
    return key === null ? t("auditoria.desconhecida", { acao: entry.action }) : t(key);
  };
  if (audit.error) return <Notice text={t(errorKey(audit.error))} tone="error" />;
  if (audit.data?.length === 0) return <p className="m-0 text-[var(--text2)]">{t("auditoria.vazio")}</p>;
  return (
    <ol data-testid="audit" className="m-0 flex list-none flex-col gap-2 p-0">
      {audit.data?.map((entry) => (
        <li
          key={entry.id}
          data-testid="audit-entry"
          className="flex items-center justify-between gap-4 rounded-[14px] bg-[var(--surface2)] px-4 py-3"
        >
          <span>{label(entry)}</span>
          <span className="text-sm text-[var(--text3)]">
            {t(entry.actorKind === "agent" ? "auditoria.porAgente" : "auditoria.porPessoa")} ·{" "}
            {formatDate(entry.at, locale)}
          </span>
        </li>
      ))}
    </ol>
  );
}
