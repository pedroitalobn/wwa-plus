/**
 * Rotas e identificadores públicos em inglês (ADR 101): o WWA+ é multi-país, então o que aparece no endereço, na API e na CLI não pode
 * depender do idioma. Cada segmento de rota do web e do backoffice, cada comando da CLI e cada nome de arquivo de tela precisa estar no
 * vocabulário abaixo; palavra nova entra aqui de propósito, em inglês. Nomes da API passam por uma lista de palavras em português que
 * já escaparam uma vez.
 */
export const ROUTE_WORDS = new Set([
  "access",
  "admin",
  "agenda",
  "agent",
  "agents",
  "apps",
  "artifacts",
  "authorize",
  "billing",
  "brain",
  "connections",
  "context",
  "conversation",
  "conversations",
  "dashboard",
  "defaults",
  "developers",
  "directory",
  "done",
  "for",
  "gallery",
  "home",
  "in",
  "inbox",
  "library",
  "live",
  "map",
  "mcp",
  "me",
  "memory",
  "models",
  "my",
  "new",
  "oauth",
  "organization",
  "p",
  "pair",
  "password",
  "permissions",
  "preferences",
  "reset",
  "scrape",
  "rules",
  "security",
  "settings",
  "sign",
  "simulated",
  "signals",
  "skills",
  "status",
  "tables",
  "team",
  "web",
  "workflow",
  "workflows",
  "workspace",
]);

/** Palavras em português que não podem voltar como nome de área, procedimento ou valor da API. */
export const PORTUGUESE_API_WORDS = [
  "batedor",
  "agentes",
  "tabelas",
  "painel",
  "mapa",
  "ajustes",
  "cobranca",
  "conexoes",
  "galeria",
  "artefatos",
  "seguranca",
  "entrar",
  "acessos",
  "biblioteca",
  "contexto",
  "permissoes",
  "raspar",
];

export interface RouteFinding {
  readonly where: string;
  readonly name: string;
  readonly word: string;
}

/** Segmentos de rota fora do vocabulário (parâmetros `$id` e a raiz passam). */
export function routeFindings(where: string, paths: readonly string[]): RouteFinding[] {
  const findings: RouteFinding[] = [];
  for (const path of paths) {
    for (const segment of path.split("/")) {
      if (segment === "" || segment.startsWith("$") || segment.startsWith(":")) continue;
      for (const word of segment.split("-")) if (!ROUTE_WORDS.has(word)) findings.push({ where, name: path, word });
    }
  }
  return findings;
}

/** Caminhos declarados no roteador do TanStack (`path: "/x"`). */
export const routerPaths = (source: string) => [...source.matchAll(/\bpath:\s*"([^"]+)"/g)].map((m) => m[1] ?? "");

/** Comandos da CLI (`command === "x"`). */
export const cliCommands = (source: string) =>
  [...source.matchAll(/command\s*===\s*"([a-z-]+)"/g)].map((m) => `/${m[1] ?? ""}`);

/** Palavras em português em nomes de contrato da API (chaves e valores entre aspas). */
export function apiFindings(where: string, source: string): RouteFinding[] {
  const findings: RouteFinding[] = [];
  // Comentário em português é documentação, não nome da API.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const word of PORTUGUESE_API_WORDS) {
    const pattern = new RegExp(`(?:^|[\\s{,"'])${word}(?:[A-Z_"':\\s]|$)`, "m");
    if (pattern.test(code)) findings.push({ where, name: word, word });
  }
  return findings;
}
