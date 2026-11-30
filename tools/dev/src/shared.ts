import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { createTranslator, resolveLocale, type Translate } from "@wwa/i18n";
import { DEFAULT_ENV, parseEnv, serializeEnv, withGeneratedSecrets } from "./env.ts";

export const t: Translate = createTranslator(resolveLocale(process.env.LC_ALL ?? process.env.LANG));

/** Garante o .env (criado com os padrões na primeira execução) e carrega os valores no ambiente deste processo. */
export function loadEnv(): Record<string, string> {
  if (!existsSync(".env")) {
    writeFileSync(".env", serializeEnv(DEFAULT_ENV));
    console.log(t("dev.info.env"));
  }
  // Token do worker e chave mestra do cofre: aleatórios, gerados na primeira vez (também em .env antigos).
  const generated = withGeneratedSecrets(readFileSync(".env", "utf8"), (key) =>
    key === "WWA_SECRETS_KEY" ? randomBytes(32).toString("base64") : randomBytes(32).toString("hex"),
  );
  if (generated.added.length > 0) {
    writeFileSync(".env", generated.text);
    console.log(t("dev.info.segredos", { chaves: generated.added.join(", ") }));
  }
  const values = { ...DEFAULT_ENV, ...parseEnv(generated.text) };
  for (const [key, value] of Object.entries(values)) process.env[key] ??= value;
  return values;
}

export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, "127.0.0.1");
  });
}

export function dockerIsRunning(): boolean {
  return spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
}

export function compose(args: readonly string[]): number {
  return spawnSync("docker", ["compose", ...args], { stdio: "inherit" }).status ?? 1;
}

export function commandExists(command: string): boolean {
  return spawnSync(command, ["--version"], { stdio: "ignore", shell: process.platform === "win32" }).status === 0;
}
