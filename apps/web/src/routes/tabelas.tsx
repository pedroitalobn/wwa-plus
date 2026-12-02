import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { OrgTable, TableColumn, TableHistoryEntry, TableRow } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useId, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { useReach } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const label = "flex flex-col gap-1 text-sm text-[var(--text2)]";
const TYPES = ["text", "number", "date", "boolean"] as const;
type ColumnType = (typeof TYPES)[number];

/** Chave da coluna a partir do rótulo ("Valor em aberto" → "valor_em_aberto"). */
const keyOf = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "c_$1")
    .slice(0, 40) || "coluna";

/** Valor digitado → valor da coluna (texto, número, data ISO, sim ou não). `undefined` quando vazio. */
function parse(type: ColumnType, raw: string): string | number | boolean | undefined {
  if (raw.trim() === "") return undefined;
  if (type === "number") return Number(raw.replace(",", "."));
  if (type === "boolean") return raw === "true";
  return raw;
}

const csvCell = (v: unknown) => {
  const text = v === undefined || v === null ? "" : String(v);
  return /[",\n;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Tabelas da organização (spec 151): dono da estrutura, acesso por time, versões, exclusão lógica, exportação e auditoria. */
export function TablesPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, can, workspace } = usePermissions();
  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Plain text={t("workspace.semIdentidade")} />;
  else if (workspace === undefined || !ready) body = null;
  else if (!can("agents.run")) body = <Plain text={t("erro.semPermissao")} />;
  else body = <Tables />;
  return (
    <section className="flex flex-col gap-6" data-testid="tabelas">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("tabelas.titulo")} />
        </h1>
        <p className="m-0 text-[var(--text2)]">{t("tabelas.subtitulo")}</p>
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

function Tables() {
  const { t } = usePreferences();
  const selection = useSelection();
  const scope = [selection.devUserId, selection.workspaceId, selection.environment];
  const list = useQuery({ queryKey: ["tables", ...scope], queryFn: () => api.tables.list(), retry: false });
  const [chosen, setChosen] = useState<string | null>(null);
  const current = chosen ?? list.data?.[0]?.id ?? null;
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="flex flex-col gap-4 lg:w-80">
        <div className={card}>
          <h2 className="m-0 text-xl font-medium">{t("tabelas.lista")}</h2>
          {list.data?.length === 0 && <p className="m-0 text-[var(--text2)]">{t("tabelas.vazio")}</p>}
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {list.data?.map((table) => (
              <li key={table.id}>
                <button
                  type="button"
                  data-testid="tabela-item"
                  aria-pressed={current === table.id}
                  onClick={() => setChosen(table.id)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] border-0 px-3 py-2 text-left text-[var(--text1)] ${
                    current === table.id ? "bg-[var(--surface3)]" : "bg-transparent"
                  }`}
                >
                  <span className="truncate">{table.name}</span>
                  <span className="text-xs text-[var(--text3)]">
                    {t(`tabelas.acesso.${table.access}` as MessageKey)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <CreateTable onCreated={setChosen} />
      </div>
      <div className="min-w-0 flex-1">{current !== null && <TableView key={current} id={current} />}</div>
    </div>
  );
}

function CreateTable({ onCreated }: { onCreated: (id: string) => void }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const [name, setName] = useState("");
  const [columns, setColumns] = useState<{ label: string; type: ColumnType }[]>([{ label: "", type: "text" }]);
  const create = useMutation({
    mutationFn: () =>
      api.tables.create({
        name,
        columns: columns
          .filter((c) => c.label.trim() !== "")
          .map((c) => ({ key: keyOf(c.label), label: c.label.trim(), type: c.type })),
      }),
    onSuccess: async (table) => {
      setName("");
      setColumns([{ label: "", type: "text" }]);
      await client.invalidateQueries({ queryKey: ["tables"] });
      onCreated(table.id);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "" && columns.some((c) => c.label.trim() !== "")) create.mutate();
  };
  return (
    <form onSubmit={submit} className={card}>
      <h2 className="m-0 text-xl font-medium">{t("tabelas.nova")}</h2>
      <label className={label}>
        {t("tabelas.nome")}
        <input
          data-testid="tabela-nome"
          className={input}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {columns.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: as colunas do rascunho só existem pela posição
        <div key={i} className="flex gap-2">
          <input
            data-testid="coluna-rotulo"
            aria-label={t("tabelas.coluna")}
            placeholder={t("tabelas.coluna")}
            className={input}
            maxLength={80}
            value={c.label}
            onChange={(e) => setColumns(columns.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
          />
          <select
            data-testid="coluna-tipo"
            aria-label={t("tabelas.tipo")}
            className={`${input} w-32`}
            value={c.type}
            onChange={(e) =>
              setColumns(columns.map((x, j) => (j === i ? { ...x, type: e.target.value as ColumnType } : x)))
            }
          >
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`tabelas.tipo.${type}` as MessageKey)}
              </option>
            ))}
          </select>
        </div>
      ))}
      <button
        type="button"
        data-testid="coluna-mais"
        className={secondary}
        onClick={() => setColumns([...columns, { label: "", type: "text" }])}
      >
        {t("tabelas.maisColuna")}
      </button>
      <button type="submit" data-testid="tabela-criar" className={primary} disabled={create.isPending}>
        {t("tabelas.criar")}
      </button>
      {create.error && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(create.error))}
        </p>
      )}
    </form>
  );
}

function TableView({ id }: { id: string }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const view = useQuery({
    queryKey: ["table", id],
    queryFn: () => api.tables.get({ id }),
    retry: false,
    refetchInterval: 2000,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["table", id] });
  const remove = useMutation({
    mutationFn: (rowId: string) => api.tables.deleteRow({ id, rowId }),
    onSuccess: refresh,
  });
  const [editing, setEditing] = useState<string | null>(null);
  if (view.error) {
    return (
      <p role="alert" className="m-0 text-[var(--error)]">
        {t(errorKey(view.error))}
      </p>
    );
  }
  if (view.data === undefined) return null;
  const { table, rows, history } = view.data;
  const writable = table.access === "owner" || table.access === "write";
  const exportCsv = () => {
    const lines = [
      table.columns.map((c) => csvCell(c.label)).join(","),
      ...rows.map((r) => table.columns.map((c) => csvCell(r.data[c.key])).join(",")),
    ];
    const url = URL.createObjectURL(new Blob([`${lines.join("\n")}\n`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${keyOf(table.name)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="flex flex-col gap-4" data-testid="tabela-aberta">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 text-xl font-medium">{table.name}</h2>
          <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs" data-testid="tabela-acesso">
            {t(`tabelas.acesso.${table.access}` as MessageKey)}
          </span>
          <button type="button" data-testid="tabela-exportar" className={`${secondary} ml-auto`} onClick={exportCsv}>
            {t("tabelas.exportar")}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm" data-testid="tabela-linhas">
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th
                    key={c.key}
                    className="px-3 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text3)]"
                  >
                    {c.label}
                  </th>
                ))}
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) =>
                editing === r.id ? (
                  <tr key={r.id} className="border-t border-[var(--border)]">
                    <td colSpan={table.columns.length + 1} className="px-3 py-2">
                      <RowForm
                        table={table}
                        row={r}
                        onDone={async () => {
                          setEditing(null);
                          await refresh();
                        }}
                      />
                    </td>
                  </tr>
                ) : (
                  <tr key={r.id} data-testid="tabela-linha" className="border-t border-[var(--border)]">
                    {table.columns.map((c) => (
                      <td key={c.key} className="px-3 py-2 align-top">
                        <Cell column={c} value={r.data[c.key]} />
                      </td>
                    ))}
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <span className="mr-2 font-mono text-[11px] text-[var(--text3)]">
                        {t(`tabelas.por.${r.createdByKind}` as MessageKey)} · v{r.version}
                      </span>
                      {writable && (
                        <>
                          <button
                            type="button"
                            data-testid="linha-editar"
                            className={secondary}
                            onClick={() => setEditing(r.id)}
                          >
                            {t("tabelas.editar")}
                          </button>{" "}
                          <button
                            type="button"
                            data-testid="linha-apagar"
                            className={secondary}
                            onClick={() => remove.mutate(r.id)}
                          >
                            {t("tabelas.apagar")}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
          {rows.length === 0 && <p className="m-0 py-2 text-[var(--text2)]">{t("tabelas.semLinhas")}</p>}
        </div>
        {writable && <RowForm table={table} row={null} onDone={refresh} />}
      </div>
      {table.access === "owner" && <Owner table={table} onChange={refresh} />}
      <History history={history} />
    </div>
  );
}

function Cell({ column, value }: { column: TableColumn; value: unknown }) {
  const { t, locale } = usePreferences();
  if (value === undefined || value === null) return null;
  if (column.type === "boolean") return <>{t(value === true ? "tabelas.sim" : "tabelas.nao")}</>;
  if (column.type === "date" && typeof value === "string") {
    return <>{formatDate(`${value}T12:00:00`, locale, { dateStyle: "short" })}</>;
  }
  return <>{String(value)}</>;
}

function RowForm({ table, row, onDone }: { table: OrgTable; row: TableRow | null; onDone: () => unknown }) {
  const { t } = usePreferences();
  const initial = Object.fromEntries(
    table.columns.map((c) => [c.key, row === null || row.data[c.key] === undefined ? "" : String(row.data[c.key])]),
  );
  const [values, setValues] = useState<Record<string, string>>(initial);
  const formId = useId();
  const save = useMutation({
    mutationFn: () => {
      const parsed: Record<string, string | number | boolean> = {};
      for (const c of table.columns) {
        const v = parse(c.type, values[c.key] ?? "");
        if (v !== undefined) parsed[c.key] = v;
      }
      return row === null
        ? api.tables.insertRow({ id: table.id, values: parsed })
        : api.tables.updateRow({ id: table.id, rowId: row.id, values: parsed });
    },
    onSuccess: async () => {
      if (row === null) setValues(Object.fromEntries(table.columns.map((c) => [c.key, ""])));
      await onDone();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form
      onSubmit={submit}
      className="flex flex-wrap items-end gap-2"
      data-testid={row === null ? "linha-nova" : "linha-edicao"}
    >
      {table.columns.map((c) => (
        <label key={c.key} htmlFor={`${formId}-${c.key}`} className={`${label} min-w-32 flex-1`}>
          {c.label}
          {c.type === "boolean" ? (
            <select
              id={`${formId}-${c.key}`}
              data-testid={`campo-${c.key}`}
              className={input}
              value={values[c.key] ?? ""}
              onChange={(e) => setValues({ ...values, [c.key]: e.target.value })}
            >
              <option value="" />
              <option value="true">{t("tabelas.sim")}</option>
              <option value="false">{t("tabelas.nao")}</option>
            </select>
          ) : (
            <input
              id={`${formId}-${c.key}`}
              data-testid={`campo-${c.key}`}
              className={input}
              type={c.type === "number" ? "number" : c.type === "date" ? "date" : "text"}
              step="any"
              value={values[c.key] ?? ""}
              onChange={(e) => setValues({ ...values, [c.key]: e.target.value })}
            />
          )}
        </label>
      ))}
      <button type="submit" data-testid={row === null ? "linha-inserir" : "linha-salvar"} className={primary}>
        {t(row === null ? "tabelas.inserir" : "tabelas.salvar")}
      </button>
      {save.error && (
        <p role="alert" className="m-0 w-full text-[var(--error)]">
          {t(errorKey(save.error))}
        </p>
      )}
    </form>
  );
}

/** Dono da estrutura: acesso por time e colunas novas. */
function Owner({ table, onChange }: { table: OrgTable; onChange: () => unknown }) {
  const { t } = usePreferences();
  const selection = useSelection();
  const { canInOrg } = usePermissions();
  const organizationId = useReach().data?.organizations.find((o) =>
    o.workspaces.some((w) => w.id === selection.workspaceId),
  )?.id;
  const directory = useQuery({
    queryKey: ["directory", organizationId],
    queryFn: () => api.directory.get({ organizationId: organizationId ?? "" }),
    enabled: organizationId !== undefined && canInOrg("members.read"),
    retry: false,
  });
  const [teamId, setTeamId] = useState("");
  const [access, setAccess] = useState<"read" | "write" | "">("write");
  const grant = useMutation({
    mutationFn: () => api.tables.setAccess({ id: table.id, teamId, access: access === "" ? null : access }),
    onSuccess: onChange,
  });
  const [column, setColumn] = useState("");
  const [type, setType] = useState<ColumnType>("text");
  const add = useMutation({
    mutationFn: () =>
      api.tables.addColumn({ id: table.id, column: { key: keyOf(column), label: column.trim(), type } }),
    onSuccess: async () => {
      setColumn("");
      await onChange();
    },
  });
  const teams = directory.data?.teams ?? [];
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? id;
  return (
    <div className={card} data-testid="tabela-dono">
      <h3 className="m-0 text-lg font-medium">{t("tabelas.acessoPorTime")}</h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {table.grants.length === 0 && <li className="text-[var(--text2)]">{t("tabelas.soDono")}</li>}
        {table.grants.map((g) => (
          <li key={g.teamId} data-testid="tabela-acesso-time">
            {teamName(g.teamId)} · {t(`tabelas.acesso.${g.access}` as MessageKey)}
          </li>
        ))}
      </ul>
      {teams.length > 0 && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (teamId !== "") grant.mutate();
          }}
        >
          <label className={`${label} flex-1`}>
            {t("tabelas.time")}
            <select
              data-testid="acesso-time"
              className={input}
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
            >
              <option value="" />
              {teams.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {t("tabelas.nivel")}
            <select
              data-testid="acesso-nivel"
              className={input}
              value={access}
              onChange={(e) => setAccess(e.target.value as "read" | "write" | "")}
            >
              <option value="write">{t("tabelas.acesso.write")}</option>
              <option value="read">{t("tabelas.acesso.read")}</option>
              <option value="">{t("tabelas.semAcesso")}</option>
            </select>
          </label>
          <button type="submit" data-testid="acesso-salvar" className={primary}>
            {t("tabelas.salvar")}
          </button>
        </form>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (column.trim() !== "") add.mutate();
        }}
      >
        <label className={`${label} flex-1`}>
          {t("tabelas.novaColuna")}
          <input
            data-testid="coluna-nova"
            className={input}
            maxLength={80}
            value={column}
            onChange={(e) => setColumn(e.target.value)}
          />
        </label>
        <select
          aria-label={t("tabelas.tipo")}
          className={`${input} w-32`}
          value={type}
          onChange={(e) => setType(e.target.value as ColumnType)}
        >
          {TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`tabelas.tipo.${x}` as MessageKey)}
            </option>
          ))}
        </select>
        <button type="submit" data-testid="coluna-adicionar" className={primary}>
          {t("tabelas.adicionarColuna")}
        </button>
      </form>
      {(grant.error ?? add.error) && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(errorKey(grant.error ?? add.error))}
        </p>
      )}
    </div>
  );
}

/** Auditoria da tabela: quem (pessoa ou agente) mudou o quê e quando. */
function History({ history }: { history: TableHistoryEntry[] }) {
  const { t, locale } = usePreferences();
  const selection = useSelection();
  const agents = useQuery({
    queryKey: ["agents", selection.devUserId, selection.workspaceId, selection.environment],
    queryFn: () => api.agents.list(),
    retry: false,
  });
  const me = useReach().data?.user.id;
  const who = (h: TableHistoryEntry) =>
    h.actorKind === "agent"
      ? (agents.data?.agents.find((a) => a.id === h.actorId)?.name ?? t("tabelas.por.agent"))
      : h.actorId === me
        ? t("agentes.cadeia.voce")
        : t("tabelas.por.person");
  return (
    <div className={card}>
      <h3 className="m-0 text-lg font-medium">{t("tabelas.auditoria")}</h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {history.map((h, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a auditoria não tem id público e a ordem é estável
          <li key={i} data-testid="tabela-historico" data-kind={h.actorKind} className="flex flex-wrap gap-2">
            <span className="font-mono text-[11px] text-[var(--text3)]">{formatDate(h.at, locale)}</span>
            <span className="font-medium">{who(h)}</span>
            <span className="text-[var(--text2)]">
              {t(`tabelas.acao.${h.action.replace("table.", "")}` as MessageKey)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
