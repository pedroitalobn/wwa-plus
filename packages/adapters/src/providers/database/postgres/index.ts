import type { DatabaseHealth } from "@wwa/core";
import pg from "pg";

/** Saúde do banco pelo Postgres: abre uma conexão curta e roda `SELECT 1`. */
export function createPostgresHealth(connectionString: string, connectTimeoutMs = 1500): DatabaseHealth {
  return {
    kind: "database",
    async check() {
      const client = new pg.Client({ connectionString, connectionTimeoutMillis: connectTimeoutMs });
      try {
        await client.connect();
        await client.query("SELECT 1");
      } finally {
        await client.end().catch(() => undefined);
      }
    },
  };
}
