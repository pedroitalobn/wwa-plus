import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createNatsHealth, createPostgresHealth } from "@wwa/adapters";
import type { Environment } from "@wwa/contracts";
import { createApp } from "./app.ts";

const env = process.env;
const port = Number(env.WWA_API_PORT ?? 4310);
const environment = (env.WWA_ENV ?? "development") as Environment;
const version =
  (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string }).version ??
  "0.0.0";

const log = (entry: Record<string, unknown>) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }));

const app = createApp({
  ports: [
    createPostgresHealth(env.DATABASE_URL ?? "postgres://wwa:wwa@localhost:5433/wwa"),
    createNatsHealth(env.NATS_URL ?? "nats://localhost:4223"),
  ],
  config: { version, environment },
  log,
});

serve({ fetch: app.fetch, port }, (info) => log({ level: "info", msg: "api pronta", port: info.port, environment }));
