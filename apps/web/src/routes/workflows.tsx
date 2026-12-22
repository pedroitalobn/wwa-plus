import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { formatDate, type MessageKey } from "@wwa/i18n";
import type { Workflow } from "@wwa/sdk";
import { Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { Failure, Gate } from "../gate.tsx";
import { usePermissions } from "../permissions.ts";
import { useScope } from "../queries.ts";
import { card, input, label, primary, suggestion } from "../styles.ts";
import { scheduleText } from "./dashboard.tsx";

const EXAMPLES = ["fluxo.exemplo.pedido", "fluxo.exemplo.lead", "fluxo.exemplo.semana"] as const;

/** Workflows (spec 139): a pessoa descreve o processo numa frase e recebe os cartões para ajustar. */
export function WorkflowsScreen() {
  const { t } = usePreferences();
  return (
    <section className="flex flex-col gap-6" data-testid="workflows">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
          <Rich text={t("fluxo.titulo")} />
        </h1>
        <p className="m-0 max-w-[62ch] text-[var(--text2)]">{t("fluxo.explica")}</p>
      </div>
      <Gate permission="agents.run">
        <Describe />
        <List />
      </Gate>
    </section>
  );
}

function Describe() {
  const { t, locale } = usePreferences();
  const { can } = usePermissions();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [objective, setObjective] = useState("");
  const create = useMutation({
    mutationFn: () =>
      api.workflows.create({
        objective,
        locale,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    onSuccess: ({ id }) => {
      client.invalidateQueries({ queryKey: ["workflows"] });
      return navigate({ to: "/workflows/$id", params: { id } });
    },
  });
  if (!can("agents.manage")) return null;
  return (
    <form
      className={card}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (objective.trim().length >= 8) create.mutate();
      }}
    >
      <label className="flex flex-col gap-2 text-xl font-medium" htmlFor="workflow-objective">
        {t("fluxo.pergunta")}
      </label>
      <textarea
        id="workflow-objective"
        data-testid="workflow-descrever"
        className={`${input} min-h-24 resize-y text-base`}
        maxLength={2000}
        placeholder={t("fluxo.campo")}
        value={objective}
        onChange={(e) => setObjective(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((key) => (
          <button key={key} type="button" className={suggestion} onClick={() => setObjective(t(key))}>
            {t(key)}
          </button>
        ))}
      </div>
      <button
        type="submit"
        data-testid="workflow-criar"
        className={`${primary} self-start`}
        disabled={create.isPending || objective.trim().length < 8}
      >
        {t(create.isPending ? "fluxo.montando" : "fluxo.montar")}
      </button>
      <Failure error={create.error} />
    </form>
  );
}

function List() {
  const { t, locale } = usePreferences();
  const list = useQuery({
    queryKey: ["workflows", ...useScope()],
    queryFn: () => api.workflows.list(),
    retry: false,
    refetchInterval: 5000,
  });
  if (list.error) return <Failure error={list.error} />;
  if (list.data === undefined) return null;
  if (list.data.length === 0) return <p className="m-0 text-[var(--text2)]">{t("fluxo.vazio")}</p>;
  return (
    <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
      {list.data.map((w) => (
        <li key={w.id}>
          <Link
            to="/workflows/$id"
            params={{ id: w.id }}
            data-testid="workflow-item"
            className={`${card} h-full text-[var(--text1)] no-underline transition-colors duration-200 hover:bg-[var(--surface2)]`}
          >
            <span className="flex flex-wrap items-start justify-between gap-2">
              <span className="min-w-0 text-xl font-medium leading-tight">{w.name}</span>
              <WorkflowState workflow={w} />
            </span>
            <span className="text-sm text-[var(--text2)]">{startsText(w, t)}</span>
            <span className={`${label} mt-auto text-[var(--text3)]`}>
              {w.lastRun === null
                ? t("fluxo.nuncaRodou")
                : `${t(`fluxo.vez.${w.lastRun.status}`)} · ${formatDate(w.lastRun.createdAt, locale)}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function startsText(w: Pick<Workflow, "definition">, t: ReturnType<typeof usePreferences>["t"]) {
  const { trigger } = w.definition;
  return trigger.kind === "schedule"
    ? `${scheduleText(trigger.schedule, t)} (${trigger.schedule.timezone})`
    : trigger.text;
}

export function WorkflowState({ workflow }: { workflow: Pick<Workflow, "activeVersion" | "version"> }) {
  const { t } = usePreferences();
  const { activeVersion, version } = workflow;
  const key: MessageKey =
    activeVersion === null ? "fluxo.desligado" : activeVersion === version ? "fluxo.ligado" : "fluxo.ligadoOutra";
  return (
    <span
      data-testid="workflow-estado"
      className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-medium ${
        activeVersion === null
          ? "bg-[var(--surface2)] text-[var(--text2)]"
          : "bg-[var(--success-bg)] text-[var(--success)]"
      }`}
    >
      {t(key, { versao: activeVersion ?? 0 })}
    </span>
  );
}
