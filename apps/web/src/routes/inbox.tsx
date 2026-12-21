import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { InboxItem } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { ClientRequests } from "../client-connections.tsx";
import { useReach } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";
import { Approvals } from "./agents.tsx";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const row = "flex flex-col gap-1 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

type State = "agent" | "you" | "other" | "attention";
const stateOf = (item: InboxItem, me: string | undefined): State => {
  if (item.conversation.handledBy !== null) return item.conversation.handledBy === me ? "you" : "other";
  const status = item.lastRun?.status;
  return status === "escalated" || status === "awaiting_approval" ? "attention" : "agent";
};

/** Inbox (spec 015): conversas do workspace, quem está com cada uma, pedidos de aprovação e o handoff para pessoa. */
export function InboxPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();

  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else
    body = (
      <>
        <Approvals canManage={can("agents.manage")} />
        <ClientRequests canManage={can("agents.manage")} />
        <Inbox />
      </>
    );

  return (
    <section className="flex flex-col gap-6" data-testid="inbox">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("inbox.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("inbox.subtitulo")}</p>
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

function Inbox() {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const me = useReach().data?.user.id;
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const items = useQuery({
    queryKey: ["inbox", ...scope],
    queryFn: () => api.inbox.list(),
    retry: false,
    refetchInterval: 1000,
  });
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const [openId, setOpenId] = useState<string | null>(null);
  const agentName = (id: string) => agents.data?.agents.find((a) => a.id === id)?.name ?? "";

  return (
    <div className={card}>
      {items.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(items.error))}
        </p>
      )}
      {items.data?.length === 0 && <p className="m-0 text-[var(--text2)]">{t("inbox.vazio")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.data?.map((item) => (
          <li key={item.conversation.id}>
            <button
              type="button"
              data-testid="inbox-item"
              className={`${row} w-full cursor-pointer border text-left ${openId === item.conversation.id ? "border-[var(--accent)]" : "border-transparent"}`}
              onClick={() => setOpenId(item.conversation.id)}
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {item.conversation.title} · {agentName(item.conversation.agentId)}
                </span>
                <span data-testid="inbox-estado" className="rounded-full bg-[var(--surface1)] px-2 py-0.5 text-xs">
                  {t(`inbox.estado.${stateOf(item, me)}` as MessageKey)}
                </span>
              </span>
              <span className="text-xs text-[var(--text3)]">
                {formatDate(item.lastActivityAt, locale)}
                {item.waiting > 0 ? ` · ${t("inbox.esperando", { n: item.waiting })}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {openId !== null && <Thread id={openId} me={me} />}
    </div>
  );
}

function Thread({ id, me }: { id: string; me: string | undefined }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const view = useQuery({
    queryKey: ["conversation", id],
    queryFn: () => api.conversations.get({ id }),
    retry: false,
    refetchInterval: 1000,
  });
  const [reply, setReply] = useState("");
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["conversation", id] });
    await client.invalidateQueries({ queryKey: ["inbox"] });
  };
  const take = useMutation({ mutationFn: () => api.inbox.take({ id }), onSuccess: refresh });
  const release = useMutation({ mutationFn: () => api.inbox.release({ id }), onSuccess: refresh });
  const send = useMutation({
    mutationFn: () => api.inbox.reply({ conversationId: id, body: reply }),
    onSuccess: async () => {
      setReply("");
      await refresh();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reply.trim() !== "") send.mutate();
  };
  const conversation = view.data?.conversation;
  const mine = conversation?.handledBy != null && conversation.handledBy === me;
  const failure = take.error ?? release.error ?? send.error ?? view.error;

  // Linha do tempo: mensagens dos turnos e respostas do agente, mais o que ficou com a pessoa e as respostas dela.
  type Entry = { key: string; at: string; who: MessageKey; text: string };
  const entries: Entry[] = [];
  for (const r of view.data?.runs ?? []) {
    entries.push({ key: `${r.id}-in`, at: r.createdAt, who: "inbox.quem.mensagem", text: r.input });
    entries.push({
      key: `${r.id}-out`,
      at: r.finishedAt ?? r.createdAt,
      who: "inbox.quem.agente",
      text: r.output ?? t(`agentes.status.${r.status}` as MessageKey),
    });
  }
  for (const m of view.data?.exchanges ?? []) {
    entries.push({
      key: m.id,
      at: m.createdAt,
      who: m.kind === "reply" ? "inbox.quem.pessoa" : "inbox.quem.mensagem",
      text: m.body,
    });
  }
  entries.sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className="flex flex-col gap-3" data-testid="inbox-conversa">
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {entries.map((e) => (
          <li key={e.key} data-testid="inbox-linha" className={row}>
            <span className="text-xs text-[var(--text3)]">
              {t(e.who)} · {formatDate(e.at, locale)}
            </span>
            <span className="whitespace-pre-wrap text-sm">{e.text}</span>
          </li>
        ))}
      </ol>
      {conversation !== undefined && conversation.handledBy === null && (
        <button
          type="button"
          data-testid="inbox-assumir"
          className={primary}
          disabled={take.isPending}
          onClick={() => take.mutate()}
        >
          {t("inbox.assumir")}
        </button>
      )}
      {conversation !== undefined && conversation.handledBy !== null && !mine && (
        <p className="m-0 text-sm text-[var(--text2)]">{t("inbox.comOutraPessoa")}</p>
      )}
      {mine && (
        <>
          <form onSubmit={submit} className="flex flex-col gap-2">
            <textarea
              data-testid="inbox-resposta"
              className={`${input} min-h-16`}
              maxLength={20000}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            <button
              type="submit"
              data-testid="inbox-responder"
              className={primary}
              disabled={send.isPending || reply.trim() === ""}
            >
              {t("inbox.responder")}
            </button>
          </form>
          <button
            type="button"
            data-testid="inbox-devolver"
            className={secondary}
            disabled={release.isPending}
            onClick={() => release.mutate()}
          >
            {t("inbox.devolver")}
          </button>
        </>
      )}
      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}
    </div>
  );
}
