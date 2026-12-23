import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { ClientRequest } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { useState } from "react";
import { api } from "./api.ts";
import { useReach } from "./context-bar.tsx";
import { Failure } from "./gate.tsx";
import { useScope } from "./queries.ts";
import { card, human, secondary } from "./styles.ts";

const row = "flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3";

/** Assistentes ligados ao WWA+ por MCP (spec 116): o endereço para colar, quem está conectado e revogar. */
export function ClientConnections({ canManage }: { canManage: boolean }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const me = useReach().data?.user.id;
  const list = useQuery({ queryKey: ["clients", ...useScope()], queryFn: () => api.clients.list(), retry: false });
  const [copied, setCopied] = useState(false);
  const revoke = useMutation({
    mutationFn: (id: string) => api.clients.revoke({ id }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["clients"] }),
  });
  const url = list.data?.url;
  return (
    <div className={card} data-testid="clientes">
      <h2 className="m-0 text-xl font-medium">{t("clientes.titulo")}</h2>
      <p className="m-0 text-sm text-[var(--text2)]">{t("clientes.texto")}</p>
      {url !== undefined && (
        <div className="flex flex-wrap items-center gap-3">
          <code
            data-testid="clientes-endereco"
            title={t("clientes.endereco")}
            className="min-w-0 break-all rounded-[14px] bg-[var(--surface2)] px-4 py-2 text-sm"
          >
            {url}
          </code>
          <button
            type="button"
            className={secondary}
            onClick={() =>
              navigator.clipboard.writeText(url).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? t("clientes.copiado") : t("clientes.copiar")}
          </button>
        </div>
      )}
      <p className="m-0 text-sm text-[var(--text2)]">
        {t("clientes.terminal")}{" "}
        <Link to="/pair" className="text-[var(--accent)]">
          {t("clientes.parear")}
        </Link>
      </p>
      <Failure error={revoke.error ?? list.error} />
      {list.data?.connections.length === 0 && <p className="m-0 text-[var(--text2)]">{t("clientes.vazio")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {list.data?.connections.map((c) => (
          <li key={c.id} data-testid="cliente" className={row}>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">{c.name}</span>
              <span className="text-xs text-[var(--text3)]">
                {t(`autorizar.nivel.${c.access}`)} ·{" "}
                {c.toolsets.map((s) => t(`autorizar.conjunto.${s}` as MessageKey)).join(", ")} ·{" "}
                {c.lastUsedAt
                  ? t("chaves.ultimoUso", { data: formatDate(c.lastUsedAt, locale) })
                  : t("chaves.nuncaUsada")}
              </span>
            </div>
            {c.revokedAt ? (
              <span className="text-sm text-[var(--text3)]">{t("chaves.revogada")}</span>
            ) : canManage || c.createdBy === me ? (
              <button
                type="button"
                data-testid="cliente-revogar"
                className={secondary}
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(c.id)}
              >
                {t("chaves.revogar")}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

const SENTENCES = new Set(["agents_create", "agents_set_apps", "gallery_install", "memory_remove", "memory_forget"]);

/** Ações que um assistente pediu e só rodam com a decisão de uma pessoa (spec 116), em frase, nunca em JSON. */
export function ClientRequests({ canManage }: { canManage: boolean }) {
  const { t, locale } = usePreferences();
  const client = useQueryClient();
  const requests = useQuery({
    queryKey: ["client-requests", ...useScope()],
    queryFn: () => api.clients.requests(),
    retry: false,
    refetchInterval: 2000,
  });
  const decide = useMutation({
    mutationFn: (input: { id: string; decision: "approved" | "refused" }) => api.clients.decide(input),
    onSettled: () => client.invalidateQueries(),
  });
  const pending = requests.data?.filter((r) => r.status === "pending") ?? [];
  const sentence = (r: ClientRequest) =>
    SENTENCES.has(r.tool)
      ? t(`pedidoCliente.${r.tool}` as MessageKey, r.details)
      : t("pedidoCliente.outro", { tool: r.tool });
  const result = decide.data?.status;
  if (pending.length === 0 && result === undefined && decide.error === null) return null;
  const outcome = { done: "feito", failed: "falhou", refused: "recusado" } as const;
  return (
    <div className={card} data-testid="pedidos-clientes">
      <h2 className="m-0 text-xl font-medium">{t("pedidoCliente.titulo")}</h2>
      {result !== undefined && (
        <p role="status" className="m-0 text-sm text-[var(--text2)]">
          {t(`pedidoCliente.${outcome[result]}`)}
        </p>
      )}
      <Failure error={decide.error} />
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {pending.map((r) => (
          <li key={r.id} data-testid="pedido-cliente" className={row}>
            <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
              <span className="font-medium [overflow-wrap:anywhere]">{sentence(r)}</span>
              {r.details.instructions !== undefined && r.details.instructions !== "" && (
                <span className="whitespace-pre-wrap text-sm text-[var(--text2)] [overflow-wrap:anywhere]">
                  {t("pedidoCliente.instrucoes", { texto: r.details.instructions })}
                </span>
              )}
              <span className="text-xs text-[var(--text3)]">
                {t("pedidoCliente.quem", { nome: r.client, data: formatDate(r.createdAt, locale) })}
              </span>
            </div>
            {canManage ? (
              <span className="flex gap-2">
                <button
                  type="button"
                  data-testid="pedido-aprovar"
                  className={human}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: r.id, decision: "approved" })}
                >
                  {t("agentes.aprovar")}
                </button>
                <button
                  type="button"
                  data-testid="pedido-recusar"
                  className={secondary}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: r.id, decision: "refused" })}
                >
                  {t("agentes.recusar")}
                </button>
              </span>
            ) : (
              <span className="text-xs text-[var(--text3)]">{t("agentes.aprovacaoSemPermissao")}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
