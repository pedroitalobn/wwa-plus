import type { HarnessTool, RunApp } from "../harness/types.ts";
import type { SecretBox } from "../web/types.ts";
import type { McpGateway, McpTokens } from "./types.ts";

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** `app_<conexão>_<tool>`, até 64 caracteres e sem repetir (spec 138, R4). */
export function appToolName(app: string, tool: string, taken: ReadonlySet<string>): string {
  const base = `app_${slug(app).slice(0, 20) || "app"}_${tool.replace(/[^A-Za-z0-9_-]+/g, "_")}`.slice(0, 64);
  if (!taken.has(base)) return base;
  for (let i = 2; ; i += 1) {
    const name = `${base.slice(0, 64 - String(i).length - 1)}_${i}`;
    if (!taken.has(name)) return name;
  }
}

const MAX_OUTPUT = 40_000;

/**
 * Ferramentas dos apps liberados para o agente (spec 138). A definição é a que a pessoa fixou (spec 127) e o preço de desfazer vem dela: o
 * que não tem desfazer espera aprovação no portão do harness. Token vencido é renovado uma vez; se não der, o modelo recebe o motivo.
 */
export function appTools(
  apps: readonly RunApp[],
  deps: {
    readonly gateway: McpGateway;
    readonly box: SecretBox;
    readonly saveAuth: (connectionId: string, authSealed: string) => Promise<unknown>;
  },
): HarnessTool[] {
  const taken = new Set<string>();
  return apps.flatMap((app) => {
    let tokens: Promise<McpTokens | null> | undefined;
    const current = () => {
      tokens ??= app.authSealed === null ? Promise.resolve(null) : deps.box.open(app.authSealed).then(JSON.parse);
      return tokens;
    };
    return app.tools.map((tool): HarnessTool => {
      const name = appToolName(app.name, tool.name, taken);
      taken.add(name);
      const schema = tool.definition.inputSchema;
      return {
        spec: {
          name,
          description: `[${app.name}] ${tool.definition.description}`.slice(0, 1000),
          parameters:
            schema !== null && typeof schema === "object" && !Array.isArray(schema)
              ? (schema as Record<string, unknown>)
              : { type: "object", properties: {} },
          undo: tool.undo,
        },
        source: app.name,
        async run(args, signal) {
          const call = async (auth: McpTokens | null) =>
            deps.gateway.callTool({
              url: app.url,
              accessToken: auth?.accessToken ?? null,
              name: tool.name,
              arguments: args,
              signal,
            });
          const auth = await current();
          let result = await call(auth);
          if (result.kind === "unauthorized" && auth !== null) {
            const renewed = await deps.gateway.refreshTokens(app.url, auth);
            if (renewed !== null) {
              tokens = Promise.resolve(renewed);
              await deps.saveAuth(app.connectionId, await deps.box.seal(JSON.stringify(renewed)));
              result = await call(renewed);
            }
          }
          if (result.kind === "unauthorized")
            return `ERRO: a conexão ${app.name} precisa de um novo login; peça a quem administra para reconectar.`;
          if (result.kind === "error") return `ERRO em ${app.name}: ${result.message.slice(0, 500)}`;
          return result.text.length > MAX_OUTPUT
            ? `${result.text.slice(0, MAX_OUTPUT)}\n[resultado cortado]`
            : result.text;
        },
      };
    });
  });
}
