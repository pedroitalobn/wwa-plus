import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { createTranslator, resolveLocale, type Translate } from "@wwa/i18n";
import { DEFAULT_ENV, parseEnv, serializeEnv } from "./env.ts";

export const t: Translate = createTranslator(resolveLocale(process.env.LC_ALL ?? process.env.LANG));

/** Garante o .env (criado com os padrões na primeira execução) e carrega os valores no ambiente deste processo. */
export function loadEnv(): Record<string, string> {
  if (!existsSync(".env")) {
    writeFileSync(".env", serializeEnv(DEFAULT_ENV));
    console.log(t("dev.info.env"));
  }
  const values = { ...DEFAULT_ENV, ...parseEnv(readFileSync(".env", "utf8")) };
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
