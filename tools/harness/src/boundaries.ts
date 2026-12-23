import { builtinModules } from "node:module";
import { posix } from "node:path";

/** Uma regra de fronteira (data-model.md, BoundaryRule). */
export interface BoundaryRule {
  readonly id: string;
  readonly message: string;
  readonly fix: string;
}

export interface BoundaryFinding {
  readonly file: string;
  readonly line: number;
  readonly specifier: string;
  readonly rule: BoundaryRule;
}

export interface ImportRef {
  readonly specifier: string;
  readonly line: number;
}

export const RULES = {
  fornecedor: {
    id: "fornecedor-fora-de-adapters",
    message: "pacote de fornecedor importado fora de packages/adapters/src/providers/<família>/<id>/",
    fix: "mova o uso para um provedor em packages/adapters/src/providers/... e exponha uma porta em packages/core",
  },
  provedor: {
    id: "provedor-importa-provedor",
    message: "um provedor importa outro provedor",
    fix: "extraia o que é comum para packages/adapters/src/shared/",
  },
  interface: {
    id: "interface-importa-host",
    message: "a interface importa o host do desktop, electron ou módulos do Node",
    fix: "exponha a capacidade pela DesktopBridge em packages/contracts e use window.wwa",
  },
  contratos: {
    id: "contratos-sem-plataforma",
    message: "packages/contracts só pode importar zod, @orpc/contract e os próprios arquivos",
    fix: "mova o código de plataforma para o app ou para packages/core",
  },
  pacoteApp: {
    id: "pacote-importa-app",
    message: "um pacote importa um app",
    fix: "mova o código compartilhado para um pacote em packages/",
  },
} as const satisfies Record<string, BoundaryRule>;

/**
 * Pacotes de fornecedor (drivers, SDKs de modelo, pagamento, e-mail, armazenamento, mensageria).
 * Entradas terminadas em "/" valem para o escopo inteiro. Pacote novo de fornecedor entra aqui no mesmo PR que o introduz.
 */
export const VENDOR_PACKAGES: readonly string[] = [
  // banco e cache
  "pg",
  "postgres",
  "mysql2",
  "mongodb",
  "redis",
  "ioredis",
  "better-sqlite3",
  "@neondatabase/",
  "@planetscale/",
  "@supabase/",
  // documentos de escritório (spec 121)
  "pdf-lib",
  "pptxgenjs",
  "jszip",
  "unpdf",
  // protocolos de ferramentas (spec 127)
  "@modelcontextprotocol/",
  // mensageria
  "nats",
  "@nats-io/",
  "kafkajs",
  "amqplib",
  // modelos
  "openai",
  "@anthropic-ai/",
  "@google/genai",
  "@google/generative-ai",
  "@mistralai/",
  "cohere-ai",
  "groq-sdk",
  // pagamento
  "stripe",
  "@stripe/",
  "@paddle/",
  // e-mail e mensagens
  "resend",
  "nodemailer",
  "@sendgrid/",
  "twilio",
  "postmark",
  // nuvem e armazenamento
  "@aws-sdk/",
  "@google-cloud/",
  "@azure/",
  "firebase",
  "firebase-admin",
  // conectores
  "@composio/",
  // identidade
  "better-auth",
  "@better-auth/",
];

const BUILTINS = new Set(builtinModules);

/** Lê imports estáticos, reexportações, `import()` dinâmico e `require()`, com a linha de cada um. */
export function extractImports(source: string): ImportRef[] {
  const refs: ImportRef[] = [];
  const patterns = [
    /\bimport\s+(?:type\s+)?[\w*{}\s,$]+\s+from\s+["']([^"']+)["']/g,
    /\bexport\s+(?:type\s+)?[\w*{}\s,$]+\s+from\s+["']([^"']+)["']/g,
    /\bimport\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const masked = maskComments(source);
  for (const pattern of patterns) {
    for (const match of masked.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier === undefined) continue;
      const line = masked.slice(0, match.index).split("\n").length;
      refs.push({ specifier, line });
    }
  }
  return refs.sort((a, b) => a.line - b.line);
}

/** Troca comentários por espaços, preservando quebras de linha (para as linhas continuarem certas). */
function maskComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, p: string) => p + " ".repeat(m.length - p.length));
}

/** Nome do pacote de um especificador bare (`@escopo/nome/sub` → `@escopo/nome`). */
export function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
}

export function isVendor(specifier: string): boolean {
  const name = packageName(specifier);
  return VENDOR_PACKAGES.some((v) => (v.endsWith("/") ? name.startsWith(v) : name === v));
}

function isNodeBuiltin(specifier: string): boolean {
  return specifier.startsWith("node:") || BUILTINS.has(packageName(specifier));
}

const PROVIDER = /^packages\/adapters\/src\/providers\/([^/]+)\/([^/]+)\//;
const INTERFACE = [/^apps\/web\/src\//, /^apps\/desktop\/src\/renderer\//, /^packages\/ui\/src\//];

/**
 * Resolve um especificador para um caminho do repositório (relativo à raiz, com "/"), quando aponta para código do
 * workspace. `workspace` mapeia nome de pacote (`@wwa/core`) para a pasta (`packages/core`).
 */
export function resolveTarget(file: string, specifier: string, workspace: ReadonlyMap<string, string>): string | null {
  if (specifier.startsWith(".")) return posix.normalize(posix.join(posix.dirname(file), specifier));
  const name = packageName(specifier);
  const dir = workspace.get(name);
  if (dir === undefined) return null;
  const rest = specifier.slice(name.length);
  return `${dir}${rest === "" ? "/" : rest}`;
}

/** Aplica as regras a um arquivo. `file` é relativo à raiz do repositório, com "/". */
export function checkFile(file: string, source: string, workspace: ReadonlyMap<string, string>): BoundaryFinding[] {
  const findings: BoundaryFinding[] = [];
  const provider = PROVIDER.exec(file);
  const isInterface = INTERFACE.some((r) => r.test(file));
  const isContracts = file.startsWith("packages/contracts/");
  const isPackage = file.startsWith("packages/");

  for (const { specifier, line } of extractImports(source)) {
    const target = resolveTarget(file, specifier, workspace);
    const add = (rule: BoundaryRule) => findings.push({ file, line, specifier, rule });

    if (!specifier.startsWith(".") && isVendor(specifier) && provider === null) add(RULES.fornecedor);

    if (provider !== null && target !== null) {
      const other = PROVIDER.exec(target.endsWith("/") ? target : `${target}/`);
      if (other !== null && (other[1] !== provider[1] || other[2] !== provider[2])) add(RULES.provedor);
    }

    if (isInterface) {
      const host = target?.startsWith("apps/desktop/src/main/") === true;
      if (host || packageName(specifier) === "electron" || isNodeBuiltin(specifier)) add(RULES.interface);
    }

    if (isContracts) {
      const own = target?.startsWith("packages/contracts/") === true;
      const allowed = ["zod", "@orpc/contract"].includes(packageName(specifier));
      if (!own && !allowed) add(RULES.contratos);
    }

    if (isPackage && (target?.startsWith("apps/") === true || packageName(specifier).startsWith("@wwa/app-"))) {
      add(RULES.pacoteApp);
    }
  }
  return findings;
}

export function formatFinding(f: BoundaryFinding): string {
  return `${f.file}:${f.line} · ${f.rule.id} · ${f.rule.message} ("${f.specifier}") · como corrigir: ${f.rule.fix}`;
}
