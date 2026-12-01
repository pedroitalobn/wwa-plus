import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MessageKey } from "@wwa/i18n";
import type { SendOutcome } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { errorKey } from "../errors.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const row = "flex flex-col gap-2 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

/** O que dizer depois de enviar (spec 152): começou, direcionada ou na fila, com o motivo quando não deu para direcionar. */
const noticeKey = (o: SendOutcome): MessageKey =>
  o.outcome === "held"
    ? "conversas.aviso.held"
    : o.outcome === "started"
      ? "conversas.aviso.started"
      : o.outcome === "steered"
        ? "conversas.aviso.steered"
        : o.reason === "awaiting_approval"
          ? "conversas.aviso.awaiting_approval"
          : o.reason === "not_running"
            ? "conversas.aviso.not_running"
            : "conversas.aviso.queued";

/** Conversas com agentes (spec 152): várias por agente, fila editável, direcionar ou enfileirar. */
export function Conversations() {
  const { t } = usePreferences();
  const selection = useSelection();
  const client = useQueryClient();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const agents = useQuery({ queryKey: ["agents", ...scope], queryFn: () => api.agents.list(), retry: false });
  const [agentId, setAgentId] = useState("");
  const chosen = agentId !== "" ? agentId : (agents.data?.agents[0]?.id ?? "");
  const conversations = useQuery({
    queryKey: ["conversations", chosen, ...scope],
    queryFn: () => api.conversations.list({ agentId: chosen }),
    enabled: chosen !== "",
    retry: false,
  });
  const [title, setTitle] = useState("");
  const [delivery, setDelivery] = useState<"queue" | "steer">("queue");
  const [openId, setOpenId] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => api.conversations.create({ agentId: chosen, title, delivery }),
    onSuccess: async (c) => {
      setTitle("");
      setOpenId(c.id);
      await client.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (chosen !== "" && title.trim() !== "") create.mutate();
  };
  if ((agents.data?.agents.length ?? 0) === 0) return null;

  return (
    <div className={card} data-testid="conversas">
      <h2 className="m-0 text-xl font-medium">{t("conversas.titulo")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("conversas.explica")}</p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("nav.agentes")}
          <select
            data-testid="conversa-agente"
            className={`${input} w-auto`}
            value={chosen}
            onChange={(e) => {
              setAgentId(e.target.value);
              setOpenId(null);
            }}
          >
            {agents.data?.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
          {t("conversas.nova")}
          <input
            data-testid="conversa-titulo"
            className={`${input} w-56`}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <ModeSelect value={delivery} onChange={setDelivery} testId="conversa-padrao" label={t("conversas.padrao")} />
        <button
          type="submit"
          data-testid="conversa-criar"
          className={primary}
          disabled={create.isPending || title.trim() === ""}
        >
          {t("conversas.criar")}
        </button>
      </form>
      {create.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(create.error))}
        </p>
      )}
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {conversations.data?.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              data-testid="conversa-item"
              className={`${secondary} ${openId === c.id ? "border-[var(--accent)] text-[var(--text1)]" : ""}`}
              onClick={() => setOpenId(c.id)}
            >
              {c.title}
            </button>
          </li>
        ))}
      </ul>
      {openId !== null && <Conversation id={openId} />}
    </div>
  );
}

function ModeSelect(props: {
  value: "queue" | "steer";
  onChange: (v: "queue" | "steer") => void;
  testId: string;
  label: string;
}) {
  const { t } = usePreferences();
  return (
    <label className="flex flex-col gap-1 text-sm text-[var(--text2)]">
      {props.label}
      <select
        data-testid={props.testId}
        className={`${input} w-auto`}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value === "steer" ? "steer" : "queue")}
      >
        <option value="queue">{t("conversas.modo.queue")}</option>
        <option value="steer">{t("conversas.modo.steer")}</option>
      </select>
    </label>
  );
}

function Conversation({ id }: { id: string }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const view = useQuery({
    queryKey: ["conversation", id],
    queryFn: () => api.conversations.get({ id }),
    retry: false,
    refetchInterval: 1000,
  });
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"queue" | "steer" | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ["conversation", id] });
  const send = useMutation({
    mutationFn: () =>
      api.conversations.send({ conversationId: id, body, mode: mode ?? view.data?.conversation.delivery ?? null }),
    onSuccess: async (o) => {
      setBody("");
      setNotice(noticeKey(o));
      await refresh();
    },
  });
  const act = useMutation({
    mutationFn: async (
      action:
        | { kind: "move"; id: string; direction: "up" | "down" }
        | { kind: "remove"; id: string }
        | { kind: "edit"; id: string; body: string }
        | { kind: "now"; id: string },
    ) => {
      if (action.kind === "move") await api.conversations.moveMessage({ id: action.id, direction: action.direction });
      else if (action.kind === "remove") await api.conversations.removeMessage({ id: action.id });
      else if (action.kind === "edit") await api.conversations.editMessage({ id: action.id, body: action.body });
      else setNotice(noticeKey(await api.conversations.sendNow({ id: action.id })));
    },
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (body.trim() !== "") send.mutate();
  };
  const failure = send.error ?? act.error ?? view.error;
  const conversation = view.data?.conversation;

  return (
    <div className="flex flex-col gap-3" data-testid="conversa">
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {view.data?.runs.map((r) => (
          <li key={r.id} data-testid="turno" data-status={r.status} className={row}>
            <span className="text-sm">{r.input}</span>
            <span data-testid="turno-resposta" className="text-sm text-[var(--text2)]">
              {r.output ?? t(`agentes.status.${r.status}` as MessageKey)}
            </span>
          </li>
        ))}
      </ol>
      {(view.data?.queue.length ?? 0) > 0 && (
        <div className="flex flex-col gap-2" data-testid="fila">
          <h3 className="m-0 text-base font-medium">{t("conversas.fila")}</h3>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {view.data?.queue.map((m) => (
              <li key={m.id} data-testid="fila-item" className={row}>
                {editing?.id === m.id ? (
                  <input
                    data-testid="fila-edicao"
                    className={input}
                    value={editing.body}
                    maxLength={20000}
                    onChange={(e) => setEditing({ id: m.id, body: e.target.value })}
                  />
                ) : (
                  <span data-testid="fila-texto" className="text-sm">
                    {m.body}
                    {m.status === "steer_pending" ? ` · ${t("conversas.direcionando")}` : ""}
                  </span>
                )}
                {m.status === "queued" && (
                  <span className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={secondary}
                      aria-label={t("conversas.subir")}
                      data-testid="fila-subir"
                      onClick={() => act.mutate({ kind: "move", id: m.id, direction: "up" })}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className={secondary}
                      aria-label={t("conversas.descer")}
                      data-testid="fila-descer"
                      onClick={() => act.mutate({ kind: "move", id: m.id, direction: "down" })}
                    >
                      ↓
                    </button>
                    {editing?.id === m.id ? (
                      <button
                        type="button"
                        className={secondary}
                        data-testid="fila-salvar"
                        onClick={() => act.mutate({ kind: "edit", id: m.id, body: editing.body })}
                      >
                        {t("conversas.salvar")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={secondary}
                        data-testid="fila-editar"
                        onClick={() => setEditing({ id: m.id, body: m.body })}
                      >
                        {t("conversas.editar")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={secondary}
                      data-testid="fila-agora"
                      onClick={() => act.mutate({ kind: "now", id: m.id })}
                    >
                      {t("conversas.enviarAgora")}
                    </button>
                    <button
                      type="button"
                      className={secondary}
                      data-testid="fila-apagar"
                      onClick={() => act.mutate({ kind: "remove", id: m.id })}
                    >
                      {t("conversas.apagar")}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-2">
        <textarea
          data-testid="conversa-mensagem"
          className={`${input} min-h-16`}
          maxLength={20000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="flex flex-wrap items-end gap-2">
          <ModeSelect
            value={mode ?? conversation?.delivery ?? "queue"}
            onChange={setMode}
            testId="conversa-modo"
            label={t("conversas.comOcupado")}
          />
          <button
            type="submit"
            data-testid="conversa-enviar"
            className={primary}
            disabled={send.isPending || body.trim() === ""}
          >
            {t("conversas.enviar")}
          </button>
        </div>
      </form>
      {notice !== null && (
        <p role="status" data-testid="conversa-aviso" className="m-0 text-sm text-[var(--text2)]">
          {t(notice)}
        </p>
      )}
      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(failure))}
        </p>
      )}
    </div>
  );
}
