/** Valores padrão do ambiente local: nenhum segredo real, só o necessário para subir tudo sem configuração. */
export const DEFAULT_ENV: Readonly<Record<string, string>> = {
  WWA_ENV: "development",
  WWA_API_PORT: "4310",
  WWA_WEB_PORT: "5310",
  POSTGRES_PORT: "5433",
  NATS_PORT: "4223",
  DATABASE_URL: "postgres://wwa:wwa@localhost:5433/wwa",
  APP_DATABASE_URL: "postgres://wwa_api:wwa_api@localhost:5433/wwa",
  AUTH_DATABASE_URL: "postgres://wwa_auth_api:wwa_auth_api@localhost:5433/wwa",
  WWA_PUBLIC_URL: "http://localhost:5310",
  WWA_SCRAPER_PORT: "4320",
  WWA_SCRAPER_URL: "http://127.0.0.1:4320",
  NATS_URL: "nats://localhost:4223",
};

/** Segredos de desenvolvimento gerados uma vez por máquina (nunca valores fixos no repositório). */
export const GENERATED_KEYS = ["WWA_SCRAPER_TOKEN", "WWA_SECRETS_KEY", "WWA_AUTH_SECRET"] as const;

/** Acrescenta ao texto do .env os segredos gerados que ainda faltam; devolve o texto novo e as chaves criadas. */
export function withGeneratedSecrets(
  text: string,
  generate: (key: (typeof GENERATED_KEYS)[number]) => string,
): { text: string; added: string[] } {
  const current = parseEnv(text);
  const added = GENERATED_KEYS.filter((key) => !current[key]);
  if (added.length === 0) return { text, added: [] };
  const lines = added.map((key) => `${key}=${generate(key)}`).join("\n");
  return { text: `${text.replace(/\n*$/, "\n")}${lines}\n`, added };
}

export function serializeEnv(values: Readonly<Record<string, string>>): string {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  return `# Gerado por pnpm dev na primeira execução. Só valores de desenvolvimento; ajuste à vontade.\n${lines.join("\n")}\n`;
}

/** Lê um arquivo .env simples (CHAVE=valor, comentários com #). */
export function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index <= 0) continue;
    values[line.slice(0, index).trim()] = line
      .slice(index + 1)
      .trim()
      .replace(/^"(.*)"$/, "$1");
  }
  return values;
}

/** Há interface gráfica para abrir o desktop? macOS e Windows sempre; Linux só com DISPLAY ou WAYLAND_DISPLAY. */
export function hasDisplay(platform: string, env: Readonly<Record<string, string | undefined>>): boolean {
  if (platform === "darwin" || platform === "win32") return true;
  return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}

export const MIN_NODE = "22.18.0";

export function nodeIsSupported(version: string, minimum = MIN_NODE): boolean {
  const [major = 0, minor = 0] = version.replace(/^v/, "").split(".").map(Number);
  const [minMajor = 0, minMinor = 0] = minimum.split(".").map(Number);
  return major > minMajor || (major === minMajor && minor >= minMinor);
}
