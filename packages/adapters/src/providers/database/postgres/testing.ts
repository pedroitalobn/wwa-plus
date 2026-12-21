import { randomBytes } from "node:crypto";
import { loadDevSeed, loadMigrations } from "@wwa/db";
import pg from "pg";
import { ensureAppLogin, migrate, runSql } from "./migrate.ts";

export interface TestDatabase {
  readonly ownerUrl: string;
  readonly appUrl: string;
  readonly authUrl: string;
  /** Consulta como dono (só para conferências nos testes). */
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, args?: unknown[]): Promise<R[]>;
  drop(): Promise<void>;
}

const SETUP_LOCK_ID = 7_301_003;

/**
 * Banco temporário para testes de integração: cria, migra, semeia e garante os logins da aplicação e do auth.
 * `adminUrl` aponta para um servidor onde o usuário pode criar bancos (WWA_TEST_DATABASE_URL).
 *
 * Papéis valem para o servidor inteiro, então a preparação entra numa fila: dois arquivos de teste ao mesmo tempo criariam o mesmo papel.
 */
export async function createTestDatabase(adminUrl: string): Promise<TestDatabase> {
  const name = `wwa_test_${randomBytes(4).toString("hex")}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  const withUrl = (user?: string, password?: string) => {
    const url = new URL(adminUrl);
    url.pathname = `/${name}`;
    if (user !== undefined) url.username = user;
    if (password !== undefined) url.password = password;
    return url.toString();
  };
  const ownerUrl = withUrl();
  const appUrl = withUrl("wwa_test_app", "wwa_test_app");
  const authUrl = withUrl("wwa_test_auth", "wwa_test_auth");
  try {
    await admin.query("select pg_advisory_lock($1)", [SETUP_LOCK_ID]);
    await admin.query(`create database ${name}`);
    await migrate(ownerUrl, loadMigrations());
    await runSql(ownerUrl, loadDevSeed());
    await ensureAppLogin(ownerUrl, appUrl, "wwa_app");
    await ensureAppLogin(ownerUrl, authUrl, "wwa_auth");
  } finally {
    // Encerrar a conexão solta a trava, também quando a preparação falha.
    await admin.end();
  }
  return {
    ownerUrl,
    appUrl,
    authUrl,
    async query<R extends pg.QueryResultRow>(sql: string, args: unknown[] = []) {
      const client = new pg.Client({ connectionString: ownerUrl });
      await client.connect();
      try {
        return (await client.query<R>(sql, args)).rows;
      } finally {
        await client.end();
      }
    },
    async drop() {
      const client = new pg.Client({ connectionString: adminUrl });
      await client.connect();
      await client.query(`drop database if exists ${name} with (force)`);
      await client.end();
    },
  };
}
