import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDate } from "@wwa/i18n";
import type { AttentionItem } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { useEffect } from "react";
import { api } from "./api.ts";
import { Approval } from "./approval.tsx";
import { ClientRequests } from "./client-connections.tsx";
import { Failure } from "./gate.tsx";
import { useAttention } from "./queries.ts";
import { secondary } from "./styles.ts";

/** Fila de atenção (spec 135): tudo o que espera a pessoa, na ordem da API. O item some daqui assim que alguém resolve na origem. */
export function AttentionQueue() {
  const { t } = usePreferences();
  const queue = useAttention();
  if (queue.error) return <Failure error={queue.error} />;
  if (queue.data === undefined) return null;
  const approvals = queue.data.filter((i) => i.kind === "approval");
  const others = queue.data.filter((i) => i.kind !== "approval" && i.kind !== "request");
  return (
    <section className="flex flex-col gap-3" data-testid="atencao" aria-labelledby="atencao-titulo">
      <h2 id="atencao-titulo" className="m-0 text-[22px] font-medium">
        {t("atencao.titulo")}
      </h2>
      {queue.data.length === 0 && (
        <p className="m-0 text-[var(--text2)]" data-testid="atencao-vazia">
          {t("atencao.vazio")}
        </p>
      )}
      {approvals.map((i) => (
        <Approval key={i.id} approval={i.approval} agentName={i.agentName} canManage>
          <OpenConversation id={i.conversationId} />
        </Approval>
      ))}
      {/* Fica montado depois da decisão, para dizer o que aconteceu com o pedido. */}
      <ClientRequests canManage />
      {others.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {others.map((i) => (
            <Item key={i.id} item={i} />
          ))}
        </ul>
      )}
    </section>
  );
}

function OpenConversation({ id }: { id: string | null }) {
  const { t } = usePreferences();
  if (id === null) return null;
  return (
    <Link to="/conversations/$id" params={{ id }} className={`${secondary} no-underline`}>
      {t("atencao.abrirConversa")}
    </Link>
  );
}

function Item({ item }: { item: Exclude<AttentionItem, { kind: "approval" | "request" }> }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const seen = useMutation({
    mutationFn: (runId: string) => api.attention.seen({ runId }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["attention"] }),
  });
  const text =
    item.kind === "failure"
      ? t(`atencao.travou.${item.reason}`, { nome: item.agentName })
      : item.kind === "check"
        ? t(item.review === null ? "atencao.conferir.rotina" : "atencao.conferir.revisao", { nome: item.agentName })
        : item.kind === "message"
          ? t("atencao.mensagem", { n: item.waiting, titulo: item.title })
          : t(item.kind === "knowledge" ? "atencao.cerebro" : "atencao.mapa", { n: item.count });
  return (
    <li
      data-testid="atencao-item"
      data-kind={item.kind}
      className="flex flex-col gap-3 rounded-[20px] border border-[var(--border)] bg-[var(--surface1)] p-4"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0">
          {text} <span className="text-sm text-[var(--text3)]">{formatDate(item.at, locale)}</span>
        </p>
        {"task" in item && (
          <p className="m-0 line-clamp-2 text-sm text-[var(--text2)] [overflow-wrap:anywhere]">{item.task}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {"conversationId" in item && <OpenConversation id={item.conversationId} />}
        {"runId" in item && item.conversationId === null && (
          <Link to="/done-for-me" className={`${secondary} no-underline`}>
            {t("atencao.ver")}
          </Link>
        )}
        {(item.kind === "knowledge" || item.kind === "map") && (
          <Link to={item.kind === "knowledge" ? "/brain" : "/map"} className={`${secondary} no-underline`}>
            {t("atencao.ver")}
          </Link>
        )}
        {"runId" in item && (
          <button
            type="button"
            data-testid="atencao-ja-vi"
            className={secondary}
            disabled={seen.isPending}
            onClick={() => seen.mutate(item.runId)}
          >
            {t("atencao.jaVi")}
          </button>
        )}
      </div>
      <Failure error={seen.error} />
    </li>
  );
}

/** Quantos itens esperam a pessoa; também no título da aba, para quem está em outra. */
export function useAttentionCount() {
  const count = useAttention().data?.length ?? 0;
  useEffect(() => {
    document.title = count > 0 ? `(${count}) WWA+` : "WWA+";
  }, [count]);
  return count;
}

/** A pílula do topo no celular: só aparece quando algo espera. */
export function AttentionPill() {
  const { t } = usePreferences();
  const count = useAttentionCount();
  if (count === 0) return null;
  return (
    <Link
      to="/inbox"
      data-testid="atencao-pilula"
      className="flex h-8 min-w-0 items-center gap-2 rounded-full border border-[var(--human)] px-3 text-sm font-medium text-[var(--text1)] no-underline"
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--human)]" />
      <span className="truncate">{t("atencao.contagem", { n: count })}</span>
    </Link>
  );
}
