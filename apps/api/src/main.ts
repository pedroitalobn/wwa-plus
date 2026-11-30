import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import {
  createCrawl4aiScraper,
  createLocalSecretBox,
  createNatsHealth,
  createPostgresHealth,
  createPostgresTenancy,
  listDevIdentities,
} from "@wwa/adapters";
import { type Environment, tenantHeaders } from "@wwa/contracts";
import { createApp } from "./app.ts";

const env = process.env;
const port = Number(env.WWA_API_PORT ?? 4310);
const environment = (env.WWA_ENV ?? "development") as Environment;
const version =
  (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string }).version ??
  "0.0.0";

const log = (entry: Record<string, unknown>) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }));

const ownerUrl = env.DATABASE_URL ?? "postgres://wwa:wwa@localhost:5433/wwa";
const appUrl = env.APP_DATABASE_URL ?? "postgres://wwa_api:wwa_api@localhost:5433/wwa";
const production = environment === "production";
// A API só usa o papel da aplicação (sem BYPASSRLS); o dono das tabelas só lista identidades de desenvolvimento, fora de produção.
const tenancy = createPostgresTenancy(appUrl, { devUserHeader: tenantHeaders.devUser });

// Cofre: chave mestra obrigatória em produção; em desenvolvimento, o `pnpm dev` gera uma no .env.
const secretsKey = env.WWA_SECRETS_KEY;
if (production && (secretsKey === undefined || secretsKey === ""))
  throw new Error("WWA_SECRETS_KEY é obrigatória em produção");
const web =
  secretsKey && env.WWA_SCRAPER_TOKEN
    ? {
        scraper: createCrawl4aiScraper({
          url: env.WWA_SCRAPER_URL ?? "http://127.0.0.1:4320",
          token: env.WWA_SCRAPER_TOKEN,
        }),
        box: createLocalSecretBox(secretsKey),
      }
    : undefined;

const app = createApp({
  ...(web ? { web } : {}),
  tenancy: {
    store: tenancy.store,
    identities: production ? null : tenancy.devIdentities,
    devIdentities: production ? null : () => listDevIdentities(ownerUrl),
  },
  ports: [createPostgresHealth(appUrl), createNatsHealth(env.NATS_URL ?? "nats://localhost:4223")],
  config: { version, environment },
  log,
});

serve({ fetch: app.fetch, port }, (info) => log({ level: "info", msg: "api pronta", port: info.port, environment }));
