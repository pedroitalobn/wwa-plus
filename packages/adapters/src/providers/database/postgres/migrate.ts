import type { SqlFile } from "@wwa/db";
import pg from "pg";

export interface MigrationReport {
  readonly applied: readonly string[];
  readonly skipped: readonly string[];
}

const LOCK_ID = 7_301_002; // trava consultiva única para migrações do WWA+

/**
 * Aplica as migrações pendentes, cada uma na própria transação, sob trava consultiva. Recusa se uma migração já aplicada mudou
 * (migrações congeladas, ADR 097). Roda com o papel dono das tabelas.
 */
export async function migrate(connectionString: string, migrations: readonly SqlFile[]): Promise<MigrationReport> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const applied: string[] = [];
  const skipped: string[] = [];
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(`create table if not exists schema_migrations (
      version text primary key,
      name text not null,
      checksum text not null,
      applied_at timestamptz not null default now()
    )`);
    await client.query("revoke all on schema_migrations from public");
    const done = new Map(
      (
        await client.query<{ version: string; checksum: string }>("select version, checksum from schema_migrations")
      ).rows.map((r) => [r.version, r.checksum]),
    );
    for (const m of migrations) {
      const label = `${m.version}_${m.name}`;
      const previous = done.get(m.version);
      if (previous !== undefined) {
        if (previous !== m.checksum) throw new MigrationChangedError(label);
        skipped.push(label);
        continue;
      }
      await client.query("begin");
      try {
        await client.query(m.sql);
        await client.query("insert into schema_migrations (version, name, checksum) values ($1, $2, $3)", [
          m.version,
          m.name,
          m.checksum,
        ]);
        await client.query("commit");
        applied.push(label);
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    await client.end();
  }
  return { applied, skipped };
}

export class MigrationChangedError extends Error {
  readonly migration: string;
  constructor(migration: string) {
    super(`a migração ${migration} já aplicada foi alterada`);
    this.migration = migration;
  }
}

/** Roda um arquivo SQL (semente) numa transação, com o papel dono. */
export async function runSql(connectionString: string, file: SqlFile): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("begin");
    await client.query(file.sql);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

/**
 * Fora de produção: garante o login (usuário e senha de `appConnectionString`) como membro de `group` (`wwa_app` para a API,
 * `wwa_auth` para o serviço de auth).
 * Em produção, quem opera cria o login com senha do cofre.
 */
export async function ensureAppLogin(
  ownerConnectionString: string,
  appConnectionString: string,
  group: "wwa_app" | "wwa_auth" = "wwa_app",
): Promise<string> {
  const url = new URL(appConnectionString);
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(user)) throw new Error("usuário da aplicação inválido em APP_DATABASE_URL");
  const client = new pg.Client({ connectionString: ownerConnectionString });
  await client.connect();
  try {
    const exists = (await client.query("select 1 from pg_roles where rolname = $1", [user])).rowCount === 1;
    const literal = (await client.query<{ q: string }>("select quote_literal($1) as q", [password])).rows[0]?.q ?? "''";
    if (!exists) await client.query(`create role ${user} login nobypassrls password ${literal}`);
    else await client.query(`alter role ${user} login nobypassrls password ${literal}`);
    await client.query(`grant ${group} to ${user}`);
  } finally {
    await client.end();
  }
  return user;
}
