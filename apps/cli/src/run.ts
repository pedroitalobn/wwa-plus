import { parseArgs } from "node:util";
import { createTranslator, type MessageKey, resolveLocale } from "@wwa/i18n";
import type { SystemStatus, WwaClient } from "@wwa/sdk";

export const DEFAULT_API = "http://localhost:4310";

export const EXIT = { ok: 0, degraded: 1, semApi: 2, uso: 64 } as const;

export interface CliIo {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly createClient: (baseUrl: string) => WwaClient;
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
