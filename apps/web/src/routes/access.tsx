import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MessageKey } from "@wwa/i18n";
import type { AssignmentScope, CustomRole, FunctionAssignment, JobFunction } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { useSession } from "../auth.ts";
import { useReach } from "../context-bar.tsx";
import { errorKey } from "../errors.ts";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";
import { DirectorySection } from "./directory.tsx";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
const label = "flex flex-col gap-1 text-sm text-[var(--text2)]";
const primary =
  "h-10 cursor-pointer self-start rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "h-8 shrink-0 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-3 text-sm text-[var(--text2)] disabled:opacity-50";
const row = "flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-[var(--surface2)] px-4 py-3";
const check = "flex items-center gap-2 text-[var(--text1)]";

const accessError = (error: unknown): MessageKey =>
  typeof error === "object" && error !== null && "code" in error && error.code === "CONFLICT"
    ? "acessos.erro.conflito"
    : errorKey(error);

/**
 * Tela "Acessos" (specs 004 e 133): papéis personalizados, funções e quem tem qual função onde; departamentos, times e a régua de
 * visibilidade, na organização do workspace atual.
 */
export function AccessPage() {
  const { t } = usePreferences();
  const selection = useSelection();
  const session = useSession();
  const { ready, canInOrg, organization } = usePermissions();

  let body: React.ReactNode = null;
  if (selection.devUserId === undefined && session.data === null) body = <Notice text={t("workspace.semIdentidade")} />;
  else if (organization === undefined || !ready) body = null;
  else {
    const manageAccess = canInOrg("access.manage");
    // Departamentos e times (spec 133): gerir exige teams.manage, e ver o diretório, members.read.
    const manageTeams = canInOrg("teams.manage") && canInOrg("members.read");
    body =
      !manageAccess && !manageTeams ? (
        <Notice text={t("erro.semPermissao")} />
      ) : (
        <>
          {manageAccess && <Manage organizationId={organization.id} canReadMembers={canInOrg("members.read")} />}
          {manageTeams && <DirectorySection organizationId={organization.id} canChangeRule={manageAccess} />}
        </>
      );
  }

  return (
    <section className="flex flex-col gap-6" data-testid="acessos">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("acessos.titulo")} />
        </h1>
        {organization && (
          <p className="m-0 text-[var(--text2)]">{t("acessos.subtitulo", { organizacao: organization.name })}</p>
        )}
      </div>
      {body}
    </section>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className={`m-0 ${card} text-[var(--text2)]`}>
      {text}
    </p>
  );
}

/** Papéis, funções e atribuições exigem access.manage; a lista de pessoas (e, com ela, atribuir) exige também members.read. */
function Manage({ organizationId, canReadMembers }: { organizationId: string; canReadMembers: boolean }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const reach = useReach();
  const key = (kind: string) => ["access", organizationId, kind];
  const input = { organizationId };
  const catalog = useQuery({ queryKey: ["authz", "catalog"], queryFn: () => api.authz.catalog(), retry: false });
  const members = useQuery({
    queryKey: key("members"),
    queryFn: () => api.members.list(input),
    enabled: canReadMembers,
    retry: false,
  });
  const roles = useQuery({ queryKey: key("roles"), queryFn: () => api.roles.list(input), retry: false });
  const functions = useQuery({ queryKey: key("functions"), queryFn: () => api.functions.list(input), retry: false });
  const assignments = useQuery({
    queryKey: key("assignments"),
    queryFn: () => api.assignments.list(input),
    retry: false,
  });
  const workspaces = reach.data?.organizations.find((o) => o.id === organizationId)?.workspaces ?? [];
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["access"] });
    await client.invalidateQueries({ queryKey: ["authz", "me"] });
  };

  const roleLabel = (ref: string) => {
    if (ref.startsWith("system:")) return t(`papel.${ref.slice("system:".length)}` as MessageKey);
    return roles.data?.find((r) => r.id === ref)?.name ?? ref;
  };
  const scopeLabel = (scope: AssignmentScope) =>
    scope.type === "organization"
      ? t("acessos.escopo.organizacao")
      : t("acessos.escopo.workspace", {
          workspace: workspaces.find((w) => w.id === scope.workspaceId)?.name ?? scope.workspaceId,
        });
  const failure = members.error ?? roles.error ?? functions.error ?? assignments.error ?? catalog.error;
  if (failure) return <Notice text={t(errorKey(failure))} />;

  return (
    <>
      {canReadMembers && (
        <People
          organizationId={organizationId}
          members={members.data ?? []}
          functions={functions.data ?? []}
          assignments={assignments.data ?? []}
          workspaces={workspaces}
          defaultRole={roleLabel(`system:${catalog.data?.defaultMemberRole ?? "operator"}`)}
          scopeLabel={scopeLabel}
          refresh={refresh}
        />
      )}
      <Functions
        organizationId={organizationId}
        functions={functions.data ?? []}
        choices={[
          ...(catalog.data?.systemRoles ?? []).filter((r) => r.key !== "owner").map((r) => r.ref),
          ...(roles.data ?? []).map((r) => r.id),
        ]}
        roleLabel={roleLabel}
        refresh={refresh}
      />
      <Roles
        organizationId={organizationId}
        roles={roles.data ?? []}
        permissions={catalog.data?.permissions ?? []}
        refresh={refresh}
      />
    </>
  );
}

function People(props: {
  organizationId: string;
  members: { userId: string; name: string; email: string; isOwner: boolean }[];
  functions: JobFunction[];
  assignments: FunctionAssignment[];
  workspaces: { id: string; name: string }[];
  defaultRole: string;
  scopeLabel: (scope: AssignmentScope) => string;
  refresh: () => Promise<void>;
}) {
  const { t } = usePreferences();
  const [userId, setUserId] = useState("");
  const [functionId, setFunctionId] = useState("");
  const [where, setWhere] = useState("organization");
  const assign = useMutation({
    mutationFn: () =>
      api.assignments.create({
        organizationId: props.organizationId,
        userId,
        functionId,
        scope: where === "organization" ? { type: "organization" } : { type: "workspace", workspaceId: where },
      }),
    onSuccess: props.refresh,
  });
  const unassign = useMutation({
    mutationFn: (id: string) => api.assignments.remove({ organizationId: props.organizationId, id }),
    onSuccess: props.refresh,
  });
  // Desligar (spec 129): em dois passos, para não sair sem querer.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [offboarded, setOffboarded] = useState<{ name: string; revoked: number } | null>(null);
  const offboard = useMutation({
    mutationFn: (m: { userId: string; name: string }) =>
      api.members.offboard({ organizationId: props.organizationId, userId: m.userId }),
    onSuccess: async (r, m) => {
      setConfirming(null);
      setOffboarded({ name: m.name, revoked: r.revokedConnections });
      await props.refresh();
    },
  });
  const assignable = props.members.filter((m) => !m.isOwner);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (userId !== "" && functionId !== "") assign.mutate();
  };
  const failure = assign.error ?? unassign.error ?? offboard.error;

  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("acessos.pessoas.titulo")}</h2>
      {offboarded !== null && (
        <p role="status" data-testid="desligamento-feito" className="m-0 text-sm text-[var(--text2)]">
          {t("acessos.desligada", { pessoa: offboarded.name, n: offboarded.revoked })}
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {props.members.map((m) => {
          const mine = props.assignments.filter((a) => a.userId === m.userId);
          return (
            <li key={m.userId} data-testid="acessos-pessoa" className={`${row} items-start`}>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{m.name}</span>
                <span className="text-xs text-[var(--text3)]">{m.email}</span>
              </div>
              <div className="flex flex-col items-end gap-1">
                {m.isOwner && <span className="text-sm text-[var(--text2)]">{t("acessos.pessoas.dona")}</span>}
                {!m.isOwner && mine.length === 0 && (
                  <span className="text-sm text-[var(--text2)]">
                    {t("acessos.pessoas.padrao", { papel: props.defaultRole })}
                  </span>
                )}
                {!m.isOwner &&
                  (confirming === m.userId ? (
                    <span className="flex items-center gap-2 text-sm text-[var(--warning)]">
                      {t("acessos.desligarAviso")}
                      <button
                        type="button"
                        data-testid="confirmar-desligamento"
                        className={secondary}
                        disabled={offboard.isPending}
                        onClick={() => offboard.mutate({ userId: m.userId, name: m.name })}
                      >
                        {t("acessos.desligarConfirmar")}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid="desligar-pessoa"
                      className={secondary}
                      onClick={() => setConfirming(m.userId)}
                    >
                      {t("acessos.desligar")}
                    </button>
                  ))}
                {mine.map((a) => (
                  <span key={a.id} data-testid="acessos-atribuicao" className="flex items-center gap-2 text-sm">
                    {props.functions.find((f) => f.id === a.functionId)?.name} · {props.scopeLabel(a.scope)}
                    <button
                      type="button"
                      className={secondary}
                      disabled={unassign.isPending}
                      onClick={() => unassign.mutate(a.id)}
                    >
                      {t("acessos.remover")}
                    </button>
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      {assignable.length > 0 && props.functions.length > 0 && (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <h3 className="m-0 text-base font-medium">{t("acessos.atribuir.titulo")}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={label}>
              {t("acessos.atribuir.pessoa")}
              <select
                data-testid="atribuir-pessoa"
                className={input}
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              >
                <option value="" />
                {assignable.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              {t("acessos.atribuir.funcao")}
              <select
                data-testid="atribuir-funcao"
                className={input}
                value={functionId}
                onChange={(e) => setFunctionId(e.target.value)}
              >
                <option value="" />
                {props.functions.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              {t("acessos.atribuir.escopo")}
              <select
                data-testid="atribuir-escopo"
                className={input}
                value={where}
                onChange={(e) => setWhere(e.target.value)}
              >
                <option value="organization">{t("acessos.escopo.organizacao")}</option>
                {props.workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {t("acessos.escopo.workspace", { workspace: w.name })}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="submit"
            data-testid="atribuir-botao"
            className={primary}
            disabled={assign.isPending || userId === "" || functionId === ""}
          >
            {t("acessos.atribuir.botao")}
          </button>
        </form>
      )}
      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(accessError(failure))}
        </p>
      )}
    </div>
  );
}

function Functions(props: {
  organizationId: string;
  functions: JobFunction[];
  choices: string[];
  roleLabel: (ref: string) => string;
  refresh: () => Promise<void>;
}) {
  const { t } = usePreferences();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: () => api.functions.create({ organizationId: props.organizationId, name, roles: picked }),
    onSuccess: async () => {
      setName("");
      setPicked([]);
      await props.refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.functions.remove({ organizationId: props.organizationId, id }),
    onSuccess: props.refresh,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "" && picked.length > 0) create.mutate();
  };
  const failure = create.error ?? remove.error;

  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("acessos.funcoes.titulo")}</h2>
      {props.functions.length === 0 && <p className="m-0 text-[var(--text2)]">{t("acessos.funcoes.vazio")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {props.functions.map((f) => (
          <li key={f.id} data-testid="acessos-funcao" className={row}>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">{f.name}</span>
              <span className="text-sm text-[var(--text2)]">{f.roles.map(props.roleLabel).join(", ")}</span>
            </div>
            <button type="button" className={secondary} onClick={() => remove.mutate(f.id)}>
              {t("acessos.remover")}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className={label}>
          {t("acessos.funcoes.nome")}
          <input
            data-testid="funcao-nome"
            className={input}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset className="m-0 flex flex-wrap gap-x-5 gap-y-2 border-0 p-0">
          <legend className="mb-2 text-sm text-[var(--text2)]">{t("acessos.funcoes.papeis")}</legend>
          {props.choices.map((ref) => (
            <label key={ref} className={check}>
              <input
                type="checkbox"
                checked={picked.includes(ref)}
                onChange={(e) => setPicked(e.target.checked ? [...picked, ref] : picked.filter((r) => r !== ref))}
              />
              {props.roleLabel(ref)}
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          data-testid="funcao-criar"
          className={primary}
          disabled={create.isPending || name.trim() === "" || picked.length === 0}
        >
          {t("acessos.funcoes.criar")}
        </button>
      </form>
      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(accessError(failure))}
        </p>
      )}
    </div>
  );
}

function Roles(props: {
  organizationId: string;
  roles: CustomRole[];
  permissions: string[];
  refresh: () => Promise<void>;
}) {
  const { t } = usePreferences();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const permissionLabel = (p: string) => t(`permissao.${p}` as MessageKey);
  const create = useMutation({
    mutationFn: () => api.roles.create({ organizationId: props.organizationId, name, permissions: picked }),
    onSuccess: async () => {
      setName("");
      setPicked([]);
      await props.refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.roles.remove({ organizationId: props.organizationId, id }),
    onSuccess: props.refresh,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== "" && picked.length > 0) create.mutate();
  };
  const failure = create.error ?? remove.error;

  return (
    <div className={card}>
      <h2 className="m-0 text-xl font-medium">{t("acessos.papeis.titulo")}</h2>
      {props.roles.length === 0 && <p className="m-0 text-[var(--text2)]">{t("acessos.papeis.vazio")}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {props.roles.map((r) => (
          <li key={r.id} data-testid="acessos-papel" className={row}>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">{r.name}</span>
              <span className="text-sm text-[var(--text2)]">{r.permissions.map(permissionLabel).join(", ")}</span>
            </div>
            <button type="button" className={secondary} onClick={() => remove.mutate(r.id)}>
              {t("acessos.remover")}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className={label}>
          {t("acessos.papeis.nome")}
          <input
            data-testid="papel-nome"
            className={input}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset className="m-0 flex flex-wrap gap-x-5 gap-y-2 border-0 p-0">
          <legend className="mb-2 text-sm text-[var(--text2)]">{t("acessos.papeis.permissoes")}</legend>
          {props.permissions.map((p) => (
            <label key={p} className={check}>
              <input
                type="checkbox"
                checked={picked.includes(p)}
                onChange={(e) => setPicked(e.target.checked ? [...picked, p] : picked.filter((x) => x !== p))}
              />
              {permissionLabel(p)}
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          data-testid="papel-criar"
          className={primary}
          disabled={create.isPending || name.trim() === "" || picked.length === 0}
        >
          {t("acessos.papeis.criar")}
        </button>
      </form>
      {failure && (
        <p role="alert" className="m-0 text-[var(--error)]">
          {t(accessError(failure))}
        </p>
      )}
    </div>
  );
}
