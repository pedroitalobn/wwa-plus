import { usePreferences } from "@wwa/ui";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";

/** Campo de mensagem da página inicial e da conversa: Enter envia, Shift+Enter quebra a linha. */
export function Composer({
  value,
  onChange,
  onSend,
  busy,
  placeholder,
  label,
  autoFocus = false,
  testId,
  sendTestId,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  busy: boolean;
  placeholder: string;
  label: string;
  autoFocus?: boolean;
  testId: string;
  sendTestId: string;
  children?: ReactNode;
}) {
  const { t } = usePreferences();
  const empty = value.trim() === "";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!empty && !busy) onSend();
  };
  const key = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!empty && !busy) onSend();
  };
  return (
    <form
      onSubmit={submit}
      className="wwa-composer flex flex-col gap-2 rounded-[28px] border border-[var(--border-visible)] bg-[var(--surface1)] p-3 shadow-[var(--shadow-1)]"
    >
      <textarea
        data-testid={testId}
        aria-label={label}
        placeholder={placeholder}
        // biome-ignore lint/a11y/noAutofocus: a página inicial existe para escrever aqui
        autoFocus={autoFocus}
        rows={2}
        maxLength={20000}
        className="wwa-grow max-h-60 w-full resize-none border-0 bg-transparent px-3 pt-2 font-[inherit] text-[var(--text1)] outline-none placeholder:text-[var(--text3)]"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={key}
      />
      <div className="flex items-end justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
        <button
          type="submit"
          data-testid={sendTestId}
          aria-label={t("conversas.enviar")}
          disabled={busy || empty}
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-[var(--accent)] text-[var(--on-accent)] transition-colors duration-200 hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4">
            <path
              d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </form>
  );
}
