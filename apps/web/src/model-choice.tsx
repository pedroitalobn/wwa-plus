import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatNumber, type Locale, type MessageKey } from "@wwa/i18n";
import type { ModelPick, ModelTeam, ModelVendor, TeamOption } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { type FormEvent, useState } from "react";
import { api } from "./api.ts";
import { errorKey } from "./errors.ts";
import { useModels } from "./queries.ts";
import { field, input, secondary } from "./styles.ts";

export const TEAMS: readonly ModelTeam[] = ["economy", "balanced", "quality"];

/** Dólares com as casas que o valor pede: uma tarefa barata custa frações de centavo. */
export const dollars = (value: number, locale: Locale) =>
  formatNumber(value, locale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: value !== 0 && value < 0.1 ? 4 : 2,
  });

export function useCountryName() {
  const { locale } = usePreferences();
  return (code: string) => new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
}

/** Modelo e esforço em uma linha: "Claude Haiku 5.5, esforço médio". */
export function usePickText() {
  const { t } = usePreferences();
  return (pick: ModelPick | null) => {
    if (pick === null) return t("modelos.indisponivel");
    if (pick.reasons.includes("demo")) return t("modelos.demonstracao");
    if (pick.effort === null) return pick.name;
    return t("modelos.comEsforco", { modelo: pick.name, esforco: t(`modelos.esforco.${pick.effort}` as MessageKey) });
  };
}

/** Troca o modelo: segue um time da curadoria ou crava um modelo que já tem chave. */
export function ModelSelect({
  value,
  onChange,
  teams = [],
  disabled = false,
  testId,
  compact = false,
}: {
  value: string;
  onChange: (model: string) => void;
  teams?: readonly TeamOption[];
  disabled?: boolean;
  testId: string;
  compact?: boolean;
}) {
  const { t } = usePreferences();
  const models = useModels();
  const text = usePickText();
  const defaultTeam = models.data?.defaultTeam ?? "balanced";
  const available = (models.data?.catalog ?? []).filter((m) => m.available);
  const known = value.startsWith("team/") || available.some((m) => m.id === value);
  const nameOf = (team: ModelTeam) => {
    const option = teams.find((o) => o.team === team);
    const name = t(`modelos.time.${team}`);
    return option === undefined ? name : `${name} · ${text(option.pick)}`;
  };
  return (
    <select
      data-testid={testId}
      aria-label={t("modelos.escolher")}
      className={
        compact
          ? "h-9 min-w-0 max-w-full truncate rounded-full border border-[var(--border-visible)] bg-[var(--surface1)] px-3 text-sm text-[var(--text1)]"
          : input
      }
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <optgroup label={t("modelos.times")}>
        <option value="team/default">{t("modelos.padrao", { time: t(`modelos.time.${defaultTeam}`) })}</option>
        {TEAMS.map((team) => (
          <option key={team} value={`team/${team}`}>
            {nameOf(team)}
          </option>
        ))}
      </optgroup>
      {(available.length > 0 || !known) && (
        <optgroup label={t("modelos.exatos")}>
          {!known && (
            <option value={value}>
              {value.startsWith("simulated/") ? t("modelos.demonstracao") : (value.split("/")[1] ?? value)}
            </option>
          )}
          {available.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

/** Conecta a chave de um fornecedor: a API confere antes de guardar e nunca a devolve. */
export function VendorKeyForm({ vendor, onDone }: { vendor: ModelVendor; onDone?: () => void }) {
  const { t } = usePreferences();
  const client = useQueryClient();
  const [key, setKey] = useState("");
  const connect = useMutation({
    mutationFn: () => api.models.connect({ vendor: vendor.id, key }),
    onSuccess: async () => {
      setKey("");
      await client.invalidateQueries({ queryKey: ["models"] });
      onDone?.();
    },
  });
  const refused = (connect.error as { code?: unknown } | null)?.code === "CONFLICT";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (key.trim().length >= 8) connect.mutate();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label className={field}>
        {t("modelos.chaveDe", { fornecedor: vendor.name })}
        <input
          data-testid="modelo-chave"
          className={input}
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          data-testid="modelo-conectar"
          className={secondary}
          disabled={connect.isPending || key.trim().length < 8}
        >
          {t(connect.isPending ? "modelos.conferindo" : "modelos.conectar")}
        </button>
        <a href={vendor.keyUrl} target="_blank" rel="noreferrer" className="text-sm text-[var(--accent)]">
          {t("modelos.ondePegar")}
        </a>
      </div>
      {connect.error !== null && (
        <p role="alert" className="m-0 text-sm text-[var(--error)]">
          {t(refused ? "modelos.chaveRecusada" : errorKey(connect.error))}
        </p>
      )}
    </form>
  );
}
