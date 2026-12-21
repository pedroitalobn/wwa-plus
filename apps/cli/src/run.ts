import { parseArgs } from "node:util";
import { createTranslator, type MessageKey, resolveLocale } from "@wwa/i18n";
import type { Reach, SystemStatus, WwaClient, WwaSelection } from "@wwa/sdk";
import { EXIT } from "./exit.ts";
import { type McpIo, mcp } from "./mcp.ts";

export const DEFAULT_API = "http://localhost:4310";

export { EXIT };

export interface CliIo {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly createClient: (baseUrl: string, selection?: WwaSelection) => WwaClient;
  /** O que `wwa mcp` usa a mais: rede, entrada padrão e a credencial guardada (spec 116). */
  readonly mcp?: Pick<McpIo, "fetch" | "lines" | "credentials" | "sleep">;
}

const overallKey: Record<SystemStatus["overall"], MessageKey> = {
  ok: "status.geral.ok",
  degraded: "status.geral.degraded",
  down: "status.geral.down",
};

/** Executa a CLI e devolve o código de saída (contrato em specs/001-monorepo-foundation/contracts/cli.md). */
export async function run(argv: readonly string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      api: { type: "string" },
      lang: { type: "string" },
      help: { type: "boolean", default: false },
      as: { type: "string" },
      workspace: { type: "string" },
      env: { type: "string" },
      proxy: { type: "string" },
      "no-proxy": { type: "boolean", default: false },
    },
  });
  const locale = resolveLocale(values.lang ?? io.env.LC_ALL ?? io.env.LANG);
  const t = createTranslator(locale);
  const api = values.api ?? io.env.WWA_API_URL ?? DEFAULT_API;
  const command = positionals[0];

  if (values.help || command === undefined) {
    io.out(t("cli.ajuda", { api: DEFAULT_API }));
    return EXIT.ok;
  }
  if (command === "me") {
    try {
      const reach = await io
        .createClient(api, { devUserId: values.as ?? io.env.WWA_DEV_USER, sessionCookie: io.env.WWA_SESSION_COOKIE })
        .tenancy.context();
      if (values.json) io.out(JSON.stringify(reach.user, null, 2));
      else {
        io.out(t("cli.contexto.pessoa", { nome: reach.user.name, email: reach.user.email }));
        io.out(t(reach.user.twoFactorEnabled ? "cli.eu.doisFatoresLigado" : "cli.eu.doisFatoresDesligado"));
      }
      return EXIT.ok;
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      if (code === "UNAUTHORIZED") {
        io.err(t("cli.erro.semIdentidade"));
        return EXIT.semIdentidade;
      }
      io.err(t("cli.erro.semApi", { url: api }));
      return EXIT.semApi;
    }
  }
  if (command === "context") {
    const devUserId = values.as ?? io.env.WWA_DEV_USER;
    let reach: Reach;
    try {
      reach = await io.createClient(api, { devUserId }).tenancy.context();
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      if (code === "UNAUTHORIZED") {
        io.err(t("cli.erro.semIdentidade"));
        return EXIT.semIdentidade;
      }
      if (code === "SERVICE_UNAVAILABLE") {
        io.err(t("cli.erro.indisponivel"));
        return EXIT.indisponivel;
      }
      io.err(t("cli.erro.semApi", { url: api }));
      return EXIT.semApi;
    }
    if (values.json) {
      io.out(JSON.stringify(reach, null, 2));
      return EXIT.ok;
    }
    io.out(t("cli.contexto.pessoa", { nome: reach.user.name, email: reach.user.email }));
    for (const organization of reach.organizations) {
      io.out(
        t("cli.contexto.organizacao", { organizacao: organization.name, enterprise: organization.enterprise.name }),
      );
      if (organization.workspaces.length === 0) io.out(t("cli.contexto.semWorkspace"));
      for (const w of organization.workspaces) {
        io.out(t("cli.contexto.workspace", { workspace: w.name, slug: w.slug, id: w.id }));
      }
    }
    return EXIT.ok;
  }
  if (command === "scrape") {
    const url = positionals[1];
    if (url === undefined) {
      io.err(t("cli.erro.rasparSemUrl"));
      return EXIT.uso;
    }
    const environment = values.env === "test" ? "test" : "live";
    const client = io.createClient(api, {
      devUserId: values.as ?? io.env.WWA_DEV_USER,
      sessionCookie: io.env.WWA_SESSION_COOKIE,
      workspaceId: values.workspace ?? io.env.WWA_WORKSPACE,
      environment,
    });
    const proxyProfileId = values["no-proxy"] ? null : values.proxy;
    try {
      const result = await client.web.scrape({ url, ...(proxyProfileId === undefined ? {} : { proxyProfileId }) });
      if (values.json) io.out(JSON.stringify(result, null, 2));
      else {
        io.out(t("cli.raspar.cabecalho", { titulo: result.title, url: result.finalUrl, status: result.status }));
        io.out("");
        io.out(result.markdown);
      }
      return EXIT.ok;
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      const known: Record<string, [MessageKey, number]> = {
        UNAUTHORIZED: ["cli.erro.semIdentidade", EXIT.semIdentidade],
        NOT_FOUND: ["cli.erro.semWorkspace", EXIT.semIdentidade],
        SERVICE_UNAVAILABLE: ["cli.erro.raspagemIndisponivel", EXIT.indisponivel],
        BLOCKED_URL: ["web.erro.bloqueada", EXIT.recusado],
        BAD_REQUEST: ["web.erro.urlInvalida", EXIT.recusado],
        SCRAPE_TIMEOUT: ["web.erro.tempo", EXIT.recusado],
        PROXY_FAILED: ["web.erro.proxy", EXIT.recusado],
        FETCH_FAILED: ["web.erro.falhou", EXIT.recusado],
        CREDITS_EXHAUSTED: ["web.erro.creditos", EXIT.recusado],
      };
      const hit = known[code];
      if (hit === undefined) {
        io.err(t("cli.erro.semApi", { url: api }));
        return EXIT.semApi;
      }
      io.err(t(hit[0]));
      return hit[1];
    }
  }
  if (command === "permissions") {
    const workspaceId = values.workspace ?? io.env.WWA_WORKSPACE;
    const client = io.createClient(api, {
      devUserId: values.as ?? io.env.WWA_DEV_USER,
      sessionCookie: io.env.WWA_SESSION_COOKIE,
    });
    try {
      const reach = await client.tenancy.context();
      // Com --workspace, as permissões ali; sem ele, as de cada organização (atribuições de organização inteira).
      const scopes =
        workspaceId === undefined
          ? reach.organizations.map((o) => ({ organization: o, workspace: undefined }))
          : reach.organizations.flatMap((o) =>
              o.workspaces.filter((w) => w.id === workspaceId).map((w) => ({ organization: o, workspace: w })),
            );
      if (scopes.length === 0 && workspaceId !== undefined) {
        io.err(t("cli.erro.semWorkspace"));
        return EXIT.semIdentidade;
      }
      const results = [];
      for (const scope of scopes) {
        const me = await client.authz.me({ organizationId: scope.organization.id, workspaceId: scope.workspace?.id });
        results.push({ ...scope, permissions: me.permissions });
      }
      if (values.json) {
        io.out(
          JSON.stringify(
            results.map((r) => ({
              organizationId: r.organization.id,
              workspaceId: r.workspace?.id ?? null,
              permissions: r.permissions,
            })),
            null,
            2,
          ),
        );
        return EXIT.ok;
      }
      for (const r of results) {
        io.out(r.workspace === undefined ? r.organization.name : `${r.organization.name} · ${r.workspace.name}`);
        if (r.permissions.length === 0) io.out(t("cli.permissoes.nenhuma"));
        for (const p of r.permissions) {
          io.out(t("cli.permissoes.linha", { descricao: t(`permissao.${p}` as MessageKey), chave: p }));
        }
      }
      return EXIT.ok;
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      if (code === "UNAUTHORIZED") {
        io.err(t("cli.erro.semIdentidade"));
        return EXIT.semIdentidade;
      }
      if (code === "SERVICE_UNAVAILABLE") {
        io.err(t("cli.erro.indisponivel"));
        return EXIT.indisponivel;
      }
      io.err(t("cli.erro.semApi", { url: api }));
      return EXIT.semApi;
    }
  }
  if (command === "mcp" && io.mcp !== undefined)
    return mcp(positionals[1], api, { ...io.mcp, out: io.out, err: io.err, env: io.env }, t);
  if (command !== "status") {
    io.err(t("cli.erro.comandoDesconhecido", { comando: command }));
    return EXIT.uso;
  }

  let status: SystemStatus;
  try {
    status = await io.createClient(api).system.status();
  } catch {
    io.err(t("cli.erro.semApi", { url: api }));
    return EXIT.semApi;
  }

  if (values.json) {
    io.out(JSON.stringify(status, null, 2));
  } else {
    io.out(
      t("cli.status.cabecalho", {
        nome: status.name,
        versao: status.version,
        ambiente: t(`ambiente.${status.environment}`),
      }),
    );
    io.out(t(overallKey[status.overall]));
    for (const dependency of status.dependencies) {
      const estado =
        dependency.latencyMs === undefined
          ? t(`estado.${dependency.state}`)
          : `${t(`estado.${dependency.state}`)} · ${t("latencia.ms", { ms: dependency.latencyMs })}`;
      io.out(t("cli.status.linha", { dependencia: t(`dependencia.${dependency.kind}`), estado }));
    }
  }
  return status.overall === "ok" ? EXIT.ok : EXIT.degraded;
}
