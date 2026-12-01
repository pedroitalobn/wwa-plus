import type { CnpjRecord, CompanyLookup, SiteRecord } from "@wwa/core";
import { createGuardedFetch } from "../../../shared/guarded-fetch.ts";

/**
 * Leitura da empresa de fora (spec 105): o CNPJ num serviço público no formato da BrasilAPI (dados abertos da Receita, sem chave) e a
 * página inicial do site, de onde saem o título, a descrição e os sinais (plataforma de loja, canais, ferramentas de marketing). Passa
 * pela guarda de destino interno; `allowInternal` só fora de produção (servidor local de teste).
 */
const MAX_BYTES = 1_000_000;

/** Sinais pela marca que cada ferramenta deixa no HTML da página. */
const FINGERPRINTS: readonly (readonly [string, RegExp])[] = [
  ["shopify", /cdn\.shopify\.com|Shopify\.theme/i],
  ["nuvemshop", /nuvemshop|tiendanube/i],
  ["vtex", /vteximg|vtexassets|vtexcommerce|vtex\.com/i],
  ["woocommerce", /woocommerce/i],
  ["mercadolivre", /mercadolivre\.com\.br|mercadolibre\.com/i],
  ["whatsapp", /wa\.me\/|api\.whatsapp\.com|web\.whatsapp\.com/i],
  ["instagram", /instagram\.com\//i],
  ["hubspot", /js\.hs-scripts\.com|hs-analytics|hubspot\.com/i],
  ["rdstation", /rdstation|rd-station/i],
  ["googleanalytics", /googletagmanager\.com|google-analytics\.com/i],
  ["vagas", /trabalhe[- ]conosco|carreiras|gupy\.io|\/vagas\b/i],
  ["agendamento", /calendly\.com|agende|agendamento|agendar/i],
];

const decode = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

export function readSiteHtml(html: string): SiteRecord {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const description =
    html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1] ??
    html.match(/<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']*)["']/i)?.[1];
  return {
    title: title === undefined ? null : decode(title).slice(0, 200) || null,
    description: description === undefined ? null : decode(description).slice(0, 400) || null,
    signals: FINGERPRINTS.filter(([, pattern]) => pattern.test(html)).map(([signal]) => signal),
  };
}

/** Porte da Receita em sigla: ME, EPP ou DEMAIS. */
const sizeOf = (porte: unknown) => {
  if (typeof porte !== "string" || porte.trim() === "") return null;
  const p = porte.toUpperCase();
  if (p.includes("MICRO")) return "ME";
  if (p.includes("PEQUENO")) return "EPP";
  return "DEMAIS";
};

const cnaeCode = (code: unknown) => {
  const digits = String(code ?? "").replace(/\D/g, "");
  return digits.length === 7 ? `${digits.slice(0, 4)}-${digits.slice(4, 5)}/${digits.slice(5)}` : digits;
};

export function readCnpjJson(body: Record<string, unknown>): CnpjRecord | null {
  const legalName = typeof body.razao_social === "string" ? body.razao_social.trim() : "";
  if (legalName === "") return null;
  const text = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
  const secondary = Array.isArray(body.cnaes_secundarios) ? body.cnaes_secundarios : [];
  return {
    legalName,
    tradeName: text(body.nome_fantasia),
    cnae:
      body.cnae_fiscal == null
        ? null
        : { code: cnaeCode(body.cnae_fiscal), description: text(body.cnae_fiscal_descricao) ?? "" },
    secondaryCnaes: secondary
      .filter(
        (c): c is { codigo: unknown; descricao: unknown } =>
          typeof c === "object" && c !== null && Number(c.codigo) > 0,
      )
      .slice(0, 20)
      .map((c) => ({ code: cnaeCode(c.codigo), description: text(c.descricao) ?? "" })),
    size: sizeOf(body.porte),
    city: text(body.municipio),
    state: text(body.uf),
    status: text(body.descricao_situacao_cadastral),
  };
}

export function createCompanyLookup(options: {
  allowInternal: boolean;
  /** Modelo do endereço do serviço de CNPJ com `{cnpj}`; padrão BrasilAPI. */
  cnpjUrl?: string | undefined;
  timeoutMs?: number;
}): CompanyLookup {
  const guarded = createGuardedFetch({ allowInternal: options.allowInternal, timeoutMs: options.timeoutMs ?? 10_000 });
  const template = options.cnpjUrl ?? "https://brasilapi.com.br/api/cnpj/v1/{cnpj}";
  return {
    async cnpj(digits) {
      if (!/^\d{14}$/.test(digits)) return null;
      const response = await guarded(template.replace("{cnpj}", digits), { headers: { accept: "application/json" } });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (text.length > MAX_BYTES) throw new Error("resposta grande demais");
      return readCnpjJson(JSON.parse(text) as Record<string, unknown>);
    },
    async site(url) {
      const response = await guarded(url, { headers: { accept: "text/html, */*;q=0.5" } });
      if (!response.ok) return null;
      const text = await response.text();
      return readSiteHtml(text.slice(0, MAX_BYTES));
    },
  };
}
