import { isLocale, SUPPORTED_LOCALES } from "@wwa/i18n";
import { type Theme, usePreferences } from "@wwa/ui";

const themes: readonly Theme[] = ["dark", "light"];

/** Seletores de idioma e de modo (Roxo ou Papel). */
export function Preferences() {
  const { t, locale, setLocale, theme, setTheme } = usePreferences();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">{t("preferencias.idioma")}</span>
        <select
          data-testid="locale"
          value={locale}
          onChange={(event) => isLocale(event.target.value) && setLocale(event.target.value)}
          className="h-9 w-full min-w-0 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface1)] px-2 text-sm text-[var(--text1)]"
        >
          {SUPPORTED_LOCALES.map((option) => (
            <option key={option} value={option}>
              {t(`idioma.${option}`)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="m-0 flex rounded-full border-0 bg-[var(--surface2)] p-1">
        <legend className="sr-only">{t("preferencias.modo")}</legend>
        {themes.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={theme === option}
            onClick={() => setTheme(option)}
            className={`h-7 cursor-pointer rounded-full border-0 px-3 text-sm font-medium ${
              theme === option ? "bg-[var(--surface1)] text-[var(--text1)]" : "bg-transparent text-[var(--text2)]"
            }`}
          >
            {t(option === "dark" ? "modo.roxo" : "modo.papel")}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
