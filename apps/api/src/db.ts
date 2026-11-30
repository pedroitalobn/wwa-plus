import { ensureAppLogin, MigrationChangedError, migrate, runSql } from "@wwa/adapters";
import { loadDevSeed, loadMigrations } from "@wwa/db";
import { createTranslator, resolveLocale } from "@wwa/i18n";

/** `node src/db.ts migrate | seed` (pnpm db:migrate, pnpm db:seed). Usa DATABASE_URL (papel dono das tabelas). */
const t = createTranslator(resolveLocale(process.env.LC_ALL ?? process.env.LANG));
const env = process.env;
const ownerUrl = env.DATABASE_URL ?? "postgres://wwa:wwa@localhost:5433/wwa";
const appUrl = env.APP_DATABASE_URL ?? "postgres://wwa_api:wwa_api@localhost:5433/wwa";
const production = env.WWA_ENV === "production";
const command = process.argv[2];

const isConnectionError = (error: unknown) =>
  error instanceof Error &&
  /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|password authentication|does not exist/.test(error.message);

async function main(): Promise<number> {
  if (command === "migrate") {
    const report = await migrate(ownerUrl, loadMigrations());
    console.log(
      t("db.migrado", {
        aplicadas: report.applied.length === 0 ? "0" : report.applied.join(", "),
        puladas: String(report.skipped.length),
      }),
    );
    if (!production) {
      console.log(t("db.loginApp", { usuario: await ensureAppLogin(ownerUrl, appUrl, "wwa_app") }));
      const authUrl = env.AUTH_DATABASE_URL ?? "postgres://wwa_auth_api:wwa_auth_api@localhost:5433/wwa";
      console.log(t("db.loginAuth", { usuario: await ensureAppLogin(ownerUrl, authUrl, "wwa_auth") }));
    }
    return 0;
  }
  if (command === "seed") {
    if (production) {
      console.error(t("db.erro.producao"));
      return 1;
    }
    await runSql(ownerUrl, loadDevSeed());
    console.log(t("db.semeado"));
    return 0;
  }
  console.error(t("db.erro.uso"));
  return 64;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    if (error instanceof MigrationChangedError)
      console.error(t("db.erro.migracaoAlterada", { migracao: error.migration }));
    else if (isConnectionError(error)) console.error(t("db.erro.conexao"));
    else console.error(error);
    process.exit(1);
  },
);
