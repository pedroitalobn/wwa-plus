export interface TextFinding {
  readonly file: string;
  readonly line: number;
  readonly text: string;
  readonly problem: string;
  readonly fix: string;
}

export interface KeyFinding {
  readonly locale: string;
  readonly key: string;
  readonly problem: string;
  readonly fix: string;
}

const LETTER = /\p{L}/u;
const ATTRS = ["title", "aria-label", "placeholder", "alt"];
const IGNORE = "i18n-ignore";
const FIX = 'mova o texto para packages/i18n/src/catalog.pt-BR.ts (e en, es) e use t("chave")';

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

/** Troca comentários e o conteúdo de strings de template por espaços, preservando as linhas. */
function mask(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, p: string) => p + " ".repeat(m.length - p.length));
}

/**
 * Procura textos visíveis escritos direto num componente (FR-024): texto entre tags e os atributos
 * `title`, `aria-label`, `placeholder` e `alt` com texto literal. Uma linha com `i18n-ignore` é pulada.
 */
export function findHardcodedTexts(file: string, source: string): TextFinding[] {
  const findings: TextFinding[] = [];
  const masked = mask(source);
  const lines = source.split("\n");
  const ignored = (line: number) => lines[line - 1]?.includes(IGNORE) === true;

  // `>` que fecha uma tag (sem espaço nem `=` antes, como em `a > b` e `=>`) e `<` que abre a próxima (`</p`, `<span`).
  for (const match of masked.matchAll(/(?<![\s=])>([^<>{}]+)<(?=[/A-Za-z])/g)) {
    const raw = match[1] ?? "";
    const text = raw.trim();
    if (!LETTER.test(text)) continue;
    // continuação de código depois de um elemento (`/>;`, `</x>);`, `&& <y`), não texto
    if (/^(?:[);,:?]|&&|\|\|)/.test(text) || /;\s*$/m.test(raw) || text.includes("=>")) continue;
    const line = lineOf(masked, (match.index ?? 0) + 1 + raw.indexOf(text));
    if (ignored(line)) continue;
    findings.push({ file, line, text, problem: "texto entre tags fora do catálogo", fix: FIX });
  }

  const attr = new RegExp(
    `\\b(${ATTRS.join("|")})\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*["'\`]([^"'\`]*)["'\`]\\s*\\})`,
    "g",
  );
  for (const match of masked.matchAll(attr)) {
    const text = (match[2] ?? match[3] ?? match[4] ?? "").trim();
    if (!LETTER.test(text)) continue;
    const line = lineOf(masked, match.index ?? 0);
    if (ignored(line)) continue;
    findings.push({ file, line, text, problem: `atributo ${match[1]} com texto fora do catálogo`, fix: FIX });
  }
  return findings.sort((a, b) => a.line - b.line);
}

type Catalog = Readonly<Record<string, unknown>>;

function shape(value: unknown): string {
  if (typeof value === "string") return "texto";
  if (typeof value === "object" && value !== null) return `plural(${Object.keys(value).sort().join(",")})`;
  return typeof value;
}

/** Compara cada idioma com o de referência: chaves faltando, sobrando, vazias ou com formato diferente. */
export function compareCatalogs(reference: string, catalogs: Readonly<Record<string, Catalog>>): KeyFinding[] {
  const findings: KeyFinding[] = [];
  const base = catalogs[reference] ?? {};
  for (const [locale, catalog] of Object.entries(catalogs)) {
    if (locale === reference) continue;
    for (const key of Object.keys(base)) {
      if (!(key in catalog)) {
        findings.push({ locale, key, problem: "chave faltando", fix: `adicione "${key}" em catalog.${locale}.ts` });
      } else if (shape(catalog[key]) !== shape(base[key])) {
        findings.push({
          locale,
          key,
          problem: `formato diferente do ${reference} (${shape(catalog[key])} × ${shape(base[key])})`,
          fix: `use o mesmo formato do catalog.${reference}.ts`,
        });
      } else if (typeof catalog[key] === "string" && (catalog[key] as string).trim() === "") {
        findings.push({ locale, key, problem: "texto vazio", fix: `traduza "${key}" em catalog.${locale}.ts` });
      }
    }
    for (const key of Object.keys(catalog)) {
      if (!(key in base)) {
        findings.push({
          locale,
          key,
          problem: `chave que não existe no ${reference}`,
          fix: `adicione no catalog.${reference}.ts ou remova de catalog.${locale}.ts`,
        });
      }
    }
  }
  return findings;
}
