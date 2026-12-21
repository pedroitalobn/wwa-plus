import type { KeyCheck, ModelCredential, ModelEntry, ModelGateway, ModelProvider, ServedModel } from "@wwa/core";
import { createAnthropicClient } from "./providers/models/anthropic/index.ts";
import { GATEWAY_PREFIXES, MODEL_CATALOG, VENDORS } from "./providers/models/catalog/index.ts";
import { createCompatibleClient } from "./providers/models/compatible/index.ts";
import { createOpenAIClient } from "./providers/models/openai/index.ts";
import { type ModelClient, ModelFailure } from "./shared/model-client.ts";

export interface ModelGatewayOptions {
  /** Chaves da instalação, por variável de ambiente. Só valem com `shareKeys` (FR-005): o cadastro é aberto e quem paga é o dono. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly shareKeys?: boolean;
  /** Endereço no lugar do oficial, por fornecedor do formato Chat Completions (ver `parseEndpoints`). Só para teste e desenvolvimento. */
  readonly endpoints?: Readonly<Record<string, string>>;
  readonly fetch?: typeof fetch;
}

/** Lê `deepseek=http://127.0.0.1:4335/v1,zai=…` (variável `WWA_MODEL_ENDPOINTS`). */
export const parseEndpoints = (value: string | undefined): Record<string, string> =>
  Object.fromEntries(
    (value ?? "").split(",").flatMap((pair) => {
      const at = pair.indexOf("=");
      return at < 1 ? [] : [[pair.slice(0, at).trim(), pair.slice(at + 1).trim()]];
    }),
  );

/** `Gemini-3.8.Flash` e `gemini-3-8-flash` são o mesmo modelo escrito de dois jeitos. */
const normal = (slug: string) =>
  slug
    .toLowerCase()
    .replace(/^models\//, "")
    .replace(/-\d{8}$/, "")
    .replaceAll(".", "-");
const slugOf = (entry: ModelEntry) => entry.id.slice(entry.vendor.length + 1);

/** Junta os fornecedores curados numa porta só (spec 131): direto com a chave de cada um ou por um gateway que alcança vários. */
export function createModelGateway(options: ModelGatewayOptions = {}): ModelGateway {
  const vendorOf = (id: string) => VENDORS.find((v) => v.id === id);

  function clientFor(vendorId: string, key: string): ModelClient {
    const vendor = vendorOf(vendorId);
    if (vendor === undefined) throw new Error(`fornecedor de modelo desconhecido: ${vendorId}`);
    const shared = { key, ...(options.fetch === undefined ? {} : { fetch: options.fetch }) };
    if (vendor.api.kind === "anthropic") return createAnthropicClient(shared);
    if (vendor.api.kind === "openai") return createOpenAIClient(shared);
    return createCompatibleClient({
      ...shared,
      baseURL: options.endpoints?.[vendorId] ?? vendor.api.baseURL,
      effort: vendor.gateway === true ? "reasoning" : "reasoning_effort",
      // A lista do gateway é pública: a chave é conferida num endereço à parte.
      ...(vendor.gateway === true ? { keyPath: "/key" } : {}),
    });
  }

  /** Modelos do catálogo que aparecem na lista do fornecedor. */
  function match(vendorId: string, listed: readonly string[]): ServedModel[] {
    const gateway = vendorOf(vendorId)?.gateway === true;
    const bySlug = new Map<string, string>();
    for (const slug of listed) {
      if (gateway) {
        const [prefix = "", name = ""] = slug.split("/");
        // Variantes (`:free`, `:nitro`) têm outras regras e ficam de fora.
        if (!name.includes(":")) bySlug.set(`${GATEWAY_PREFIXES[prefix] ?? prefix}/${normal(name)}`, slug);
      } else bySlug.set(`${vendorId}/${normal(slug)}`, slug.replace(/^models\//, ""));
    }
    return MODEL_CATALOG.flatMap((e) => {
      const slug = bySlug.get(`${e.vendor}/${normal(slugOf(e))}`);
      return slug === undefined ? [] : [{ id: e.id, slug }];
    });
  }

  /** Pedido mínimo a um modelo: diz se a chave o alcança quando a lista não resolve. */
  async function reaches(client: ModelClient, entry: ModelEntry): Promise<boolean> {
    try {
      await client.complete({
        slug: slugOf(entry),
        model: entry.id,
        messages: [{ role: "user", content: "oi" }],
        tools: [],
        effort: null,
        maxTokens: 16,
        signal: AbortSignal.timeout(15_000),
      });
      return true;
    } catch (error) {
      if (!(error instanceof ModelFailure)) throw error;
      // Resposta cortada, recusada, sem saldo ou no limite: a chave e o modelo existem.
      if (["cut", "declined", "no_balance", "limit"].includes(error.reason)) return true;
      if (error.reason === "invalid") return false;
      throw error;
    }
  }

  const catalogOf = (vendorId: string) => MODEL_CATALOG.filter((e) => e.vendor === vendorId);
  const allOf = (vendorId: string): ServedModel[] => catalogOf(vendorId).map((e) => ({ id: e.id, slug: slugOf(e) }));

  const shared: ModelCredential[] =
    options.shareKeys === true
      ? VENDORS.flatMap((v) => {
          const key = options.env?.[v.env]?.trim();
          // O gateway da instalação não entra: sem conferir a lista não dá para saber que modelos ele alcança.
          return key === undefined || key === "" || v.gateway === true
            ? []
            : [{ vendor: v.id, key, models: allOf(v.id) }];
        })
      : [];

  return {
    vendors: VENDORS.map(({ api: _api, env: _env, ...vendor }) => vendor),
    catalog: MODEL_CATALOG,
    shared,
    async checkKey(vendorId, key): Promise<KeyCheck> {
      const client = clientFor(vendorId, key);
      try {
        const listed = await client.list();
        const served = listed === null ? [] : match(vendorId, listed);
        if (served.length > 0 || vendorOf(vendorId)?.gateway === true) return { status: "ok", models: served };
        const probed = await Promise.all(
          catalogOf(vendorId).map(async (e) => ((await reaches(client, e)) ? [{ id: e.id, slug: slugOf(e) }] : [])),
        );
        return { status: "ok", models: probed.flat() };
      } catch (error) {
        if (error instanceof ModelFailure && error.reason === "refused_key") return { status: "refused" };
        return { status: "unreachable" };
      }
    },
    providers(credentials): ModelProvider[] {
      // Direto antes do gateway: mesma resposta, sem intermediário.
      const ordered = credentials.toSorted(
        (a, b) => Number(vendorOf(a.vendor)?.gateway ?? false) - Number(vendorOf(b.vendor)?.gateway ?? false),
      );
      return ordered.flatMap((credential) => {
        // Fornecedor que saiu do catálogo não derruba os outros.
        if (vendorOf(credential.vendor) === undefined) return [];
        const client = clientFor(credential.vendor, credential.key);
        const slugs = new Map(credential.models.map((m) => [m.id, m.slug]));
        return [
          {
            id: credential.vendor,
            entries: MODEL_CATALOG.filter((e) => slugs.has(e.id)),
            complete({ model, messages, tools, effort, signal }) {
              const slug = slugs.get(model);
              if (slug === undefined) throw new ModelFailure("invalid");
              return client.complete({ slug, model, messages, tools, effort: effort ?? null, signal });
            },
          },
        ];
      });
    },
  };
}
