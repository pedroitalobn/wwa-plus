import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { MessageKey } from "@wwa/i18n";
import { Orbita, Rich, usePreferences } from "@wwa/ui";
import { type FormEvent, type ReactNode, useState } from "react";
import { api } from "../api.ts";
import { ContextBar, useWorkspaceFallback } from "../context-bar.tsx";
import { Failure, Gate, Notice } from "../gate.tsx";
import { usePermissions } from "../permissions.ts";
import { useSelection } from "../selection.ts";
import { card, field, human, input, primary, secondary } from "../styles.ts";
import { Preferences } from "./preferences.tsx";

const LEVELS = ["read", "operate", "manage"] as const;
type Level = (typeof LEVELS)[number];
const DEFAULT_SETS = ["guide", "agents", "tasks", "inbox", "emergency"] as const;
const EXTRA_SETS = ["knowledge", "connections", "usage"] as const;
type ToolSet = (typeof DEFAULT_SETS)[number] | (typeof EXTRA_SETS)[number];
type Grant = { requestId: string } | { code: string };

/** Moldura das duas telas: uma coluna, sem o menu, para a decisão ficar sozinha. */
function Frame({ children }: { children: ReactNode }) {
  useWorkspaceFallback();
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-6 sm:py-12">
      <div className="flex w-full max-w-[560px] flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <Orbita size={40} />
          <Preferences />
        </div>
        {children}
      </div>
    </main>
  );
}

const Heading = ({ text }: { text: string }) => (
  <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight [overflow-wrap:anywhere]">
    <Rich text={text} />
  </h1>
);

/** Consentimento de um app que pediu acesso pelo navegador (spec 116). */
export function AuthorizePage({ request }: { request: string }) {
  return (
    <Frame>
      <Consent grant={{ requestId: request }} />
    </Frame>
  );
}

/** Pareamento: a pessoa confere o código que o terminal mostrou. */
export function PairPage({ code }: { code: string | undefined }) {
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typed.trim() !== "") void navigate({ to: "/pair", search: { code: typed.trim() } });
  };
  return (
    <Frame>
      {code !== undefined ? (
        <Consent grant={{ code }} />
      ) : (
        <>
          <Heading text={t("parear.titulo")} />
          <form onSubmit={submit} className={card}>
            <p className="m-0 text-[var(--text2)]">{t("parear.texto")}</p>
            <label className={field}>
              {t("parear.codigo")}
              <input
                data-testid="parear-codigo"
                className={`${input} h-12 font-[family-name:var(--font-mono)] text-lg uppercase tracking-[0.14em]`}
                maxLength={12}
                autoComplete="off"
                spellCheck={false}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
            <button type="submit" data-testid="parear-continuar" className={primary} disabled={typed.trim() === ""}>
              {t("parear.continuar")}
            </button>
          </form>
        </>
      )}
    </Frame>
  );
}

function Consent({ grant }: { grant: Grant }) {
  const { t } = usePreferences();
  const selection = useSelection();
  const { workspace } = usePermissions();
  const pending = useQuery({
    queryKey: ["clients", "pending", grant, selection.devUserId],
    queryFn: () => api.clients.pending(grant),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [done, setDone] = useState<"allowed" | "refused" | "returning" | null>(null);
  const finish = (redirectTo: string | null, result: "allowed" | "refused") => {
    setDone(redirectTo === null ? result : "returning");
    if (redirectTo !== null) globalThis.location.assign(redirectTo);
  };
  if (done !== null) {
    const text = {
      allowed: "autorizar.pronto",
      refused: "autorizar.recusado",
      returning: "autorizar.voltando",
    } as const;
    return (
      <div data-testid="autorizar-fim">
        <Notice text={t(text[done])} />
      </div>
    );
  }
  const code = (pending.error as { code?: unknown } | null)?.code;
  if (code === "NOT_FOUND") return <Notice text={t("autorizar.vencido")} tone="error" />;
  if (pending.error !== null && code !== "UNAUTHORIZED") return <Failure error={pending.error} />;
  // O nome vem de fora: um asterisco nele não pode virar destaque do título.
  const name = pending.data?.name.replaceAll("*", "") ?? "";
  return (
    <>
      {pending.data !== undefined && (
        <div className="flex flex-col gap-3">
          <Heading text={t("autorizar.titulo", { nome: name })} />
          <p className="m-0 text-[var(--text2)]">{t("autorizar.texto")}</p>
          <p
            data-testid="autorizar-destino"
            className="m-0 rounded-[14px] bg-[var(--warning-bg)] px-4 py-3 text-sm text-[var(--warning)] [overflow-wrap:anywhere]"
          >
            {pending.data.returnsTo === null
              ? t("autorizar.terminal")
              : t("autorizar.volta", { destino: pending.data.returnsTo })}
          </p>
        </div>
      )}
      <div className={card}>
        <h2 className="m-0 text-[22px] font-medium">{t("autorizar.onde")}</h2>
        {workspace !== undefined && (
          <p className="m-0 text-[var(--text2)]" data-testid="autorizar-onde">
            {workspace.organization.name} · {workspace.name}
          </p>
        )}
        <ContextBar />
      </div>
      {pending.data !== undefined && (
        <Gate permission="agents.run" denied={<Notice text={t("autorizar.semPermissao")} tone="error" />}>
          <Choices grant={grant} onDone={finish} />
        </Gate>
      )}
    </>
  );
}

function Choices({
  grant,
  onDone,
}: {
  grant: Grant;
  onDone: (redirectTo: string | null, result: "allowed" | "refused") => void;
}) {
  const { t, locale } = usePreferences();
  const canManage = usePermissions().can("agents.manage");
  const [level, setLevel] = useState<Level>("operate");
  const [sets, setSets] = useState<readonly ToolSet[]>(DEFAULT_SETS);
  const [cleanup, setCleanup] = useState(false);
  const access = canManage || level !== "manage" ? level : "operate";
  const approve = useMutation({
    mutationFn: () =>
      api.clients.approve({
        ...grant,
        access,
        toolsets: [...sets],
        allowCleanup: access === "manage" && cleanup,
        locale,
      }),
    onSuccess: (r) => onDone(r.redirectTo, "allowed"),
  });
  const deny = useMutation({
    mutationFn: () => api.clients.deny(grant),
    onSuccess: (r) => onDone(r.redirectTo, "refused"),
  });
  const busy = approve.isPending || deny.isPending;
  return (
    <form
      className={`${card} gap-6`}
      onSubmit={(event) => {
        event.preventDefault();
        approve.mutate();
      }}
    >
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-3 p-0 text-[22px] font-medium">{t("autorizar.nivel")}</legend>
        {LEVELS.filter((l) => l !== "manage" || canManage).map((l) => (
          <label
            key={l}
            className={`flex cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3 ${access === l ? "border-[var(--accent)] bg-[var(--accent-subtle)]" : "border-[var(--border)]"}`}
          >
            <input
              type="radio"
              name="access"
              data-testid={`autorizar-nivel-${l}`}
              className="mt-1 accent-[var(--accent)]"
              checked={access === l}
              onChange={() => setLevel(l)}
            />
            <span className="flex flex-col">
              <span className="font-medium">{t(`autorizar.nivel.${l}`)}</span>
              <span className="text-sm text-[var(--text2)]">{t(`autorizar.nivel.${l}.desc`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="m-0 grid grid-cols-1 gap-x-5 gap-y-2 border-0 p-0 sm:grid-cols-2">
        <legend className="mb-3 p-0 text-[22px] font-medium">{t("autorizar.conjuntos")}</legend>
        {[...DEFAULT_SETS, ...EXTRA_SETS].map((s) => (
          <label key={s} className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              data-testid={`autorizar-conjunto-${s}`}
              className="accent-[var(--accent)]"
              checked={sets.includes(s)}
              onChange={(e) => setSets(e.target.checked ? [...sets, s] : sets.filter((x) => x !== s))}
            />
            {t(`autorizar.conjunto.${s}` as MessageKey)}
          </label>
        ))}
      </fieldset>
      {access === "manage" && (
        <label className="flex cursor-pointer items-start gap-2 text-sm text-[var(--text2)]">
          <input
            type="checkbox"
            data-testid="autorizar-sem-perguntar"
            className="mt-1 accent-[var(--accent)]"
            checked={cleanup}
            onChange={(e) => setCleanup(e.target.checked)}
          />
          {t("autorizar.semPerguntar")}
        </label>
      )}
      <Failure error={approve.error ?? deny.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" data-testid="autorizar-aprovar" className={human} disabled={busy || sets.length === 0}>
          {t("autorizar.aprovar")}
        </button>
        <button
          type="button"
          data-testid="autorizar-recusar"
          className={secondary}
          disabled={busy}
          onClick={() => deny.mutate()}
        >
          {t("autorizar.recusar")}
        </button>
      </div>
    </form>
  );
}
