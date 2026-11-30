import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface SqlFile {
  /** Número da migração (`0001`), ou o nome da semente. */
  readonly version: string;
  readonly name: string;
  readonly sql: string;
  /** SHA-256 do conteúdo: migração aplicada não pode mudar (congelada). */
  readonly checksum: string;
}

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));
const SEED_DIR = fileURLToPath(new URL("../seed/", import.meta.url));
const MIGRATION_FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;

const checksum = (sql: string) => createHash("sha256").update(sql).digest("hex");

/** Migrações em ordem, lidas de `packages/db/migrations/NNNN_nome.sql`. */
export function loadMigrations(dir = MIGRATIONS_DIR): SqlFile[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => {
      const match = MIGRATION_FILE.exec(file);
      if (match === null) throw new Error(`nome de migração inválido: ${file} (use NNNN_nome.sql)`);
      const sql = readFileSync(`${dir}${file}`, "utf8");
      return { version: match[1] ?? "", name: match[2] ?? "", sql, checksum: checksum(sql) };
    });
}

/** Semente de desenvolvimento (nunca em produção). */
export function loadDevSeed(dir = SEED_DIR): SqlFile {
  const sql = readFileSync(`${dir}dev.sql`, "utf8");
  return { version: "seed", name: "dev", sql, checksum: checksum(sql) };
}
