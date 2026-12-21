import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { McpCredentials, McpIo } from "./mcp.ts";

/** Arquivo só da pessoa (0600), trocado de uma vez para outro `wwa mcp` nunca ler pela metade. */
export function fileCredentials(env: Readonly<Record<string, string | undefined>>): McpIo["credentials"] {
  const path = join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "wwa", "credentials.json");
  return {
    path,
    async load() {
      try {
        return JSON.parse(await readFile(path, "utf8")) as McpCredentials;
      } catch {
        return {};
      }
    },
    async save(all) {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      const next = `${path}.${process.pid}`;
      await writeFile(next, JSON.stringify(all, null, 2), { mode: 0o600 });
      await chmod(next, 0o600);
      await rename(next, path);
    },
  };
}
