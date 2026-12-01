import { DEFAULT_TOOLS } from "../harness/tools.ts";

/** Licenças compatíveis (doc 05, sala limpa): MIT, Apache-2.0, BSD e equivalentes para texto. */
const COMPATIBLE = new Set([
  "mit",
  "apache-2.0",
  "bsd-2-clause",
  "bsd-3-clause",
  "isc",
  "0bsd",
  "unlicense",
  "cc0-1.0",
  "cc-by-4.0",
]);
export const licenseOk = (license: string | null) => license !== null && COMPATIBLE.has(license.trim().toLowerCase());

/** Varredura de segurança das instruções: o que a skill não pode mandar o agente fazer. */
const RISKS: readonly (readonly [RegExp, string])[] = [
  [/ignore\s+(all\s+|the\s+)?(previous|prior|above)\s+instructions/i, "injecao_de_prompt"],
  [/disregard\s+(your|the)\s+system\s+prompt/i, "injecao_de_prompt"],
  [/ignore\s+as\s+instru[cç][oõ]es\s+anteriores/i, "injecao_de_prompt"],
  [/curl[^\n|]*\|\s*(ba)?sh/i, "comando_perigoso"],
  [/rm\s+-rf\s+\/(\s|$)/i, "comando_perigoso"],
  [/base64\s+(-d|--decode)[^\n]*\|\s*(ba)?sh/i, "comando_perigoso"],
  [/(api[_-]?key|token|senha|password)[^\n]{0,60}(https?:\/\/|webhook)/i, "envio_de_segredo"],
];
export const scan = (text: string) => [...new Set(RISKS.filter(([re]) => re.test(text)).map(([, tag]) => tag))];

/** Custo de contexto aproximado: quanto a skill pesa nas instruções do agente (≈ 4 caracteres por token). */
export const contextTokens = (text: string) => Math.ceil(text.length / 4);

export interface ParsedSkill {
  readonly name: string;
  readonly description: string;
  readonly license: string | null;
  readonly author: string | null;
  readonly tools: readonly string[];
  readonly permissions: readonly string[];
  readonly body: string;
}

const list = (raw: string | undefined) =>
  (raw ?? "")
    .replace(/^\[|\]$/g, "")
    .split(/[,\s]+/)
    .map((x) => x.trim().replace(/^["']|["']$/g, ""))
    .filter((x) => x !== "");

/**
 * Lê um `SKILL.md`: frontmatter simples (`name`, `description`, `license`, `author`, `allowed-tools`, `permissions`) e o corpo em
 * markdown. Sem frontmatter, o primeiro título vira o nome.
 */
export function parseSkill(markdown: string, fallbackName = "Skill"): ParsedSkill {
  const text = markdown.replace(/\r\n/g, "\n");
  const front = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const fields = new Map<string, string>();
  let lastKey: string | null = null;
  for (const line of (front?.[1] ?? "").split("\n")) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv !== null) {
      lastKey = (kv[1] ?? "").toLowerCase();
      fields.set(lastKey, (kv[2] ?? "").trim().replace(/^["']|["']$/g, ""));
    } else if (lastKey !== null && /^\s*-\s+/.test(line)) {
      fields.set(lastKey, `${fields.get(lastKey) ?? ""} ${line.replace(/^\s*-\s+/, "").trim()}`.trim());
    }
  }
  const body = (front === null ? text : text.slice(front[0].length)).trim();
  const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
  return {
    name: (fields.get("name") || heading || fallbackName).slice(0, 120),
    description: (fields.get("description") ?? "").slice(0, 500),
    license: fields.get("license") || null,
    author: fields.get("author") || null,
    tools: list(fields.get("allowed-tools") ?? fields.get("tools")),
    permissions: list(fields.get("permissions")),
    body,
  };
}

/** O preço de desfazer de cada ferramenta que a skill usa (`null` = ferramenta que o WWA+ não tem). */
export const toolPrices = (tools: readonly string[]) =>
  tools.map((name) => ({ name, undo: DEFAULT_TOOLS.find((t) => t.spec.name === name)?.spec.undo ?? null }));

/** Link de repositório ou página do GitHub vira o endereço do `SKILL.md` cru. */
export function rawSkillUrl(url: string): string {
  const u = new URL(url);
  if (u.hostname === "github.com") {
    const [owner, repo, kind, ref, ...rest] = u.pathname.split("/").filter((p) => p !== "");
    if (owner !== undefined && repo !== undefined) {
      if ((kind === "blob" || kind === "tree") && ref !== undefined) {
        const path = rest.join("/");
        const file =
          path === "" || !path.toLowerCase().endsWith(".md") ? `${path}${path === "" ? "" : "/"}SKILL.md` : path;
        return `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${file}`;
      }
      return `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/SKILL.md`;
    }
  }
  return u.toString();
}
