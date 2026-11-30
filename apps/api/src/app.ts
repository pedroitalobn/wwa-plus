import { implement } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { contract } from "@wwa/contracts";
import { type HealthPort, runSystemStatus, type StatusConfig } from "@wwa/core";
import { Hono } from "hono";

export interface AppDeps {
  readonly ports: readonly HealthPort[];
  readonly config: StatusConfig;
  readonly log?: (entry: Record<string, unknown>) => void;
}

/** Monta a API: oRPC em `/rpc` (contratos de `@wwa/contracts`) e `GET /health` para orquestradores. */
export function createApp(deps: AppDeps): Hono {
  const os = implement(contract);
  const router = os.router({
    system: {
      status: os.system.status.handler(() => runSystemStatus(deps.ports, deps.config)),
      echo: os.system.echo.handler(({ input }) => ({
        message: input.message,
        receivedAt: (deps.config.now?.() ?? new Date()).toISOString(),
      })),
    },
  });
  const rpc = new RPCHandler(router);
  const app = new Hono();

  app.use(async (c, next) => {
    const start = performance.now();
    await next();
    deps.log?.({
      level: "info",
      msg: "request",
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    });
  });

  app.get("/health", (c) => c.json({ ok: true }));

  app.use("/rpc/*", async (c, next) => {
    const { matched, response } = await rpc.handle(c.req.raw, { prefix: "/rpc", context: {} });
    if (matched) return c.newResponse(response.body, response);
    await next();
  });

  return app;
}
