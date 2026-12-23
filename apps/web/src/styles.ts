/** Classes que se repetem nas telas (design system WWA): cartão 28, campo 14, pílula para tudo que se aperta. */
export const card =
  "flex flex-col gap-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface1)] p-6 shadow-[var(--shadow-1)]";
export const input =
  "w-full rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-3 py-2 text-[var(--text1)] font-[inherit]";
export const primary =
  "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-[var(--accent)] px-5 font-medium text-[var(--on-accent)] no-underline transition-colors duration-200 hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40";
export const secondary =
  "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-visible)] bg-transparent px-4 text-sm font-medium text-[var(--text1)] no-underline transition-colors duration-200 hover:bg-[var(--surface2)] disabled:cursor-not-allowed disabled:opacity-40";
/** Sugestão que a pessoa toca para preencher um campo: quebra a linha em vez de estourar a largura. */
export const suggestion =
  "min-h-9 max-w-full cursor-pointer rounded-[20px] border border-[var(--border-visible)] bg-transparent px-4 py-1.5 text-left text-sm font-medium text-[var(--text1)] transition-colors duration-200 hover:bg-[var(--surface2)]";
/** Só o momento em que a pessoa decide (aprovar). */
export const human =
  "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-[var(--human)] px-5 text-sm font-medium text-[var(--on-human)] disabled:cursor-not-allowed disabled:opacity-40";
export const label = "font-[family-name:var(--font-mono)] text-[11px] font-medium uppercase tracking-[0.14em]";
export const field = "flex flex-col gap-1 text-sm text-[var(--text2)]";
