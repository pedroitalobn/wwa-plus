import type { MessageKey } from "@wwa/i18n";
import type { CrossReview } from "@wwa/sdk";
import { usePreferences } from "@wwa/ui";
import { modelName, useModels } from "./queries.ts";
import { label } from "./styles.ts";

/** O nome de quem revisou: os dois de demonstração têm nome próprio, para a pessoa distinguir um do outro. */
export function useReviewerName() {
  const { t } = usePreferences();
  const models = useModels();
  return (id: string) =>
    id === "simulated/review-promises" || id === "simulated/review-values"
      ? t(`revisao.revisor.${id === "simulated/review-promises" ? "promessas" : "valores"}`)
      : (modelName(models.data, id) ?? id.split("/").at(-1) ?? id);
}

/** Os dois pareceres lado a lado (spec 132): nenhum desempata o outro, e quem decide é a pessoa. */
export function ReviewOpinions({ review }: { review: CrossReview }) {
  const { t } = usePreferences();
  const nameOf = useReviewerName();
  const summary =
    review.outcome === "unavailable"
      ? t(review.why === "budget" ? "revisao.semOrcamento" : "revisao.semFornecedores")
      : t(`revisao.resultado.${review.outcome}`);
  return (
    <section
      data-testid="revisao"
      data-outcome={review.outcome}
      aria-label={t("revisao.titulo")}
      className="flex flex-col gap-3 rounded-[14px] bg-[var(--surface2)] p-4 text-sm"
    >
      <div className="flex flex-col gap-1">
        <span className={`${label} text-[var(--text3)]`}>{t("revisao.titulo")}</span>
        <p className="m-0 text-[var(--text1)]">{summary}</p>
      </div>
      {review.opinions.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {review.opinions.map((o) => (
            <div
              key={`${o.vendor} ${o.model}`}
              data-testid="parecer"
              data-verdict={o.verdict}
              className="flex min-w-0 flex-col gap-2 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] p-3"
            >
              <span className="font-medium break-words">{nameOf(o.model)}</span>
              <span className={o.verdict === "approve" ? "text-[var(--success)]" : "text-[var(--warning)]"}>
                {t(`revisao.parecer.${o.verdict}` as MessageKey)}
              </span>
              {o.findings.length > 0 && (
                <ul className="m-0 flex flex-col gap-1 pl-4 text-[var(--text2)]">
                  {o.findings.map((f) => (
                    <li key={f} className="break-words">
                      {f}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
