import { createTranslator, type Locale, resolveLocale, type Translate } from "@wwa/i18n";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";

export type Theme = "dark" | "light";

interface Preferences {
  readonly locale: Locale;
  readonly setLocale: (locale: Locale) => void;
  readonly theme: Theme;
  readonly setTheme: (theme: Theme) => void;
  readonly t: Translate;
}

const PreferencesContext = createContext<Preferences | null>(null);

function stored(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Sem armazenamento (modo privado): a preferência vale só nesta sessão.
  }
}

/** Idioma e modo (Roxo ou Papel) da interface, guardados no navegador; idioma inicial vem do sistema. */
export function PreferencesProvider({ children, initialLocale }: { children: ReactNode; initialLocale?: string }) {
  const [locale, setLocaleState] = useState<Locale>(() =>
    resolveLocale(initialLocale ?? stored("wwa.locale") ?? globalThis.navigator?.language),
  );
  const [theme, setThemeState] = useState<Theme>(() => (stored("wwa.theme") === "light" ? "light" : "dark"));

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = theme;
  }, [locale, theme]);

  const value = useMemo<Preferences>(
    () => ({
      locale,
      theme,
      t: createTranslator(locale),
      setLocale: (next) => {
        store("wwa.locale", next);
        setLocaleState(next);
      },
      setTheme: (next) => {
        store("wwa.theme", next);
        setThemeState(next);
      },
    }),
    [locale, theme],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("usePreferences precisa estar dentro de PreferencesProvider");
  return value;
}

/** Tradutor do idioma atual. */
export function useT(): Translate {
  return usePreferences().t;
}
