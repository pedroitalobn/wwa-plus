import type { MarketEntry, SkillCatalogPort } from "@wwa/core";
import { createGuardedFetch } from "../../../shared/guarded-fetch.ts";

/**
 * Catálogo de skills de fora (specs 148 e 149): baixa um `SKILL.md` por link e busca nos registros do mercado configurados (índices
 * JSON `{ source, skills: [{ name, description, url, license, stars }] }`). Passa pela guarda de destino interno; `allowInternal` só fora
 * de produção (registro local de teste).
 */
const MAX_BYTES = 200_000;

async function readText(response: Response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new Error("arquivo grande demais");
  return text;
}

interface IndexFile {
  readonly source?: string;
  readonly skills?: readonly {
    name?: string;
    description?: string;
    url?: string;
    license?: string | null;
    stars?: number;
  }[];
}

export function createSkillCatalog(options: {
  allowInternal: boolean;
  registries: readonly string[];
  timeoutMs?: number;
}): SkillCatalogPort {
  const guarded = createGuardedFetch({ allowInternal: options.allowInternal, timeoutMs: options.timeoutMs ?? 15_000 });
  return {
    async fetchSkill(url) {
      return readText(await guarded(url, { headers: { accept: "text/markdown, text/plain;q=0.9, */*;q=0.5" } }));
    },
    async searchMarket(query) {
      const words = query
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      const found: (MarketEntry & { score: number })[] = [];
      for (const registry of options.registries) {
        let index: IndexFile;
        try {
          index = JSON.parse(
            await readText(await guarded(registry, { headers: { accept: "application/json" } })),
          ) as IndexFile;
        } catch {
          continue;
        }
        for (const s of index.skills ?? []) {
          if (typeof s.name !== "string" || typeof s.url !== "string") continue;
          const hay = `${s.name} ${s.description ?? ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
          const score = words.filter((w) => hay.includes(w)).length;
          if (score === 0) continue;
          found.push({
            name: s.name,
            description: s.description ?? "",
            url: new URL(s.url, registry).toString(),
            license: s.license ?? null,
            stars: typeof s.stars === "number" ? s.stars : 0,
            source: index.source ?? new URL(registry).host,
            score,
          });
        }
      }
      return found.sort((a, b) => b.score - a.score || b.stars - a.stars).map(({ score: _s, ...entry }) => entry);
    },
  };
}
