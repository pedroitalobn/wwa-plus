import { Rich, usePreferences } from "@wwa/ui";
import { useState } from "react";
import { api } from "../api.ts";
import { errorKey } from "../errors.ts";

const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
const primary =
  "h-10 cursor-pointer rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] disabled:opacity-50";
const secondary =
  "h-10 cursor-pointer rounded-full border border-[var(--border-visible)] bg-transparent px-5 text-[var(--text2)] disabled:opacity-50";

/** Página do provedor de pagamento simulado (só fora de produção; spec 005): paga ou desiste e volta para a Cobrança. */
export function SimulatedCheckoutPage() {
  const { t } = usePreferences();
  const params = new URLSearchParams(globalThis.location.search);
  const sessionId = params.get("sessao") ?? "";
  const plan = params.get("plano") ?? "";
  const back = params.get("volta") ?? "/cobranca";
  const cancel = params.get("cancela") ?? "/cobranca";
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const go = async (outcome: "pay" | "abandon") => {
    setBusy(true);
    try {
      await api.dev.payCheckout({ sessionId, outcome });
      const target = new URL(outcome === "pay" ? back : cancel, globalThis.location.origin);
      if (outcome === "pay") target.searchParams.set("sessao", sessionId);
      globalThis.location.assign(`${target.pathname}${target.search}`);
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  };
  return (
    <section className="flex flex-col gap-6">
      <h1 className="m-0 text-4xl font-medium leading-tight tracking-tight">
        <Rich text={t("simulado.titulo")} />
      </h1>
      <div className={card}>
        <p className="m-0 text-[var(--text2)]">{t("simulado.aviso")}</p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            data-testid="simulado-pagar"
            className={primary}
            disabled={busy}
            onClick={() => go("pay")}
          >
            {t("simulado.pagar", { plano: plan })}
          </button>
          <button
            type="button"
            data-testid="simulado-desistir"
            className={secondary}
            disabled={busy}
            onClick={() => go("abandon")}
          >
            {t("simulado.desistir")}
          </button>
        </div>
        {failure !== null && (
          <p role="alert" className="m-0 text-[var(--error)]">
            {t(errorKey(failure))}
          </p>
        )}
      </div>
    </section>
  );
}
