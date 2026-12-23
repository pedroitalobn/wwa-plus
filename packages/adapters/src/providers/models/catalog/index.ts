import type { Effort, ModelClass, ModelEntry, ModelVendor, WorkKind } from "@wwa/core";

/**
 * Catálogo curado (spec 131, doc 22). Preços em US$ por milhão de tokens, conferidos em 2026-12-21 na tabela pública do LiteLLM 1.114.2
 * (MIT) e na referência da API do Claude; `source` é a página oficial que a tabela cita para cada modelo. Classe e "indicado para" são
 * curadoria editorial nossa, ainda sem medição própria, e a tela diz isso.
 */
export const CATALOG_CHECKED_AT = "2026-12-21";

/** Como falar com cada fornecedor. `key` é a variável de ambiente da chave da instalação (FR-005). */
export interface VendorEntry extends ModelVendor {
  readonly api:
    | { readonly kind: "anthropic" }
    | { readonly kind: "openai" }
    | { readonly kind: "compatible"; readonly baseURL: string };
  readonly env: string;
}

const compatible = (baseURL: string) => ({ kind: "compatible", baseURL }) as const;

export const VENDORS: readonly VendorEntry[] = [
  {
    id: "anthropic",
    name: "Anthropic",
    country: "US",
    keyUrl: "https://platform.claude.com/settings/keys",
    api: { kind: "anthropic" },
    env: "ANTHROPIC_API_KEY",
  },
  {
    id: "openai",
    name: "OpenAI",
    country: "US",
    keyUrl: "https://platform.openai.com/api-keys",
    api: { kind: "openai" },
    env: "OPENAI_API_KEY",
  },
  {
    id: "google",
    name: "Google",
    country: "US",
    keyUrl: "https://aistudio.google.com/apikey",
    api: compatible("https://generativelanguage.googleapis.com/v1beta/openai/"),
    env: "GEMINI_API_KEY",
  },
  {
    id: "xai",
    name: "xAI",
    country: "US",
    keyUrl: "https://console.x.ai",
    api: compatible("https://api.x.ai/v1"),
    env: "XAI_API_KEY",
  },
  {
    id: "mistral",
    name: "Mistral",
    country: "FR",
    keyUrl: "https://console.mistral.ai/api-keys",
    api: compatible("https://api.mistral.ai/v1"),
    env: "MISTRAL_API_KEY",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    country: "CN",
    keyUrl: "https://platform.deepseek.com/api_keys",
    api: compatible("https://api.deepseek.com/v1"),
    env: "DEEPSEEK_API_KEY",
  },
  {
    id: "moonshot",
    name: "Moonshot (Kimi)",
    country: "CN",
    keyUrl: "https://platform.kimi.ai",
    api: compatible("https://api.moonshot.ai/v1"),
    env: "MOONSHOT_API_KEY",
  },
  {
    id: "zai",
    name: "Z.ai (GLM)",
    country: "CN",
    keyUrl: "https://z.ai/manage-apikey/apikey-list",
    api: compatible("https://api.z.ai/api/paas/v4"),
    env: "ZAI_API_KEY",
  },
  {
    id: "alibaba",
    name: "Alibaba (Qwen)",
    country: "CN",
    keyUrl: "https://modelstudio.console.alibabacloud.com",
    api: compatible("https://dashscope-intl.aliyuncs.com/compatible-mode/v1"),
    env: "DASHSCOPE_API_KEY",
  },
  {
    id: "minimax",
    name: "MiniMax",
    country: "CN",
    keyUrl: "https://platform.minimax.io",
    api: compatible("https://api.minimax.io/v1"),
    env: "MINIMAX_API_KEY",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    country: "US",
    keyUrl: "https://openrouter.ai/keys",
    gateway: true,
    api: compatible("https://openrouter.ai/api/v1"),
    env: "OPENROUTER_API_KEY",
  },
];

/** Prefixo do gateway para o nosso id de fornecedor, quando muda. */
export const GATEWAY_PREFIXES: Readonly<Record<string, string>> = {
  "x-ai": "xai",
  moonshotai: "moonshot",
  "z-ai": "zai",
  qwen: "alibaba",
  mistralai: "mistral",
};

const UP_TO_MAX: readonly Effort[] = ["low", "medium", "high", "xhigh", "max"];
const UP_TO_HIGH: readonly Effort[] = ["low", "medium", "high"];
const LOW_HIGH_MAX: readonly Effort[] = ["low", "high", "max"];

const CLAUDE = "https://platform.claude.com/docs/en/about-claude/pricing";
const OPENAI = "https://developers.openai.com/api/docs/pricing";
const GEMINI = "https://ai.google.dev/gemini-api/docs/pricing";
const XAI = "https://docs.x.ai/docs/models";
const DEEPSEEK = "https://api-docs.deepseek.com/quick_start/pricing";
const MISTRAL = "https://docs.mistral.ai/getting-started/models/";
const KIMI = "https://platform.kimi.ai/docs/pricing/chat";
const GLM = "https://docs.z.ai/guides/overview/pricing";
const QWEN = "https://www.alibabacloud.com/help/en/model-studio/models";
const MINIMAX = "https://platform.minimax.io/docs/guides/pricing-paygo";

type Row = readonly [
  id: string,
  name: string,
  cls: ModelClass,
  input: number,
  output: number,
  context: number,
  efforts: readonly Effort[],
  source: string,
  fits: readonly WorkKind[],
  long?: { readonly tokens: number; readonly input: number; readonly output: number },
];

const ROWS: readonly Row[] = [
  // Leves: volume alto, resposta rápida.
  [
    "anthropic/claude-haiku-5-5",
    "Claude Haiku 5.5",
    "light",
    0.1,
    0.5,
    1_000_000,
    UP_TO_MAX,
    CLAUDE,
    ["service", "sales", "content", "operations"],
    { tokens: 100_000, input: 0.5, output: 2.5 },
  ],
  [
    "openai/gpt-6-luna",
    "GPT-6 Luna",
    "light",
    0.1,
    0.5,
    922_000,
    UP_TO_MAX,
    OPENAI,
    ["service", "sales", "analysis", "operations"],
    { tokens: 272_000, input: 0.2, output: 0.75 },
  ],
  [
    "google/gemini-3.5-flash-lite",
    "Gemini 3.5 Flash-Lite",
    "light",
    0.3,
    2.5,
    1_048_576,
    UP_TO_HIGH,
    GEMINI,
    ["service", "documents", "operations"],
  ],
  [
    "mistral/mistral-small-latest",
    "Mistral Small",
    "light",
    0.15,
    0.6,
    262_144,
    [],
    MISTRAL,
    ["service", "content", "operations"],
  ],
  ["deepseek/deepseek-v4-flash", "DeepSeek V4 Flash", "light", 0.3, 1.2, 1_000_000, [], DEEPSEEK, ["analysis", "code"]],
  ["zai/glm-5.3-flash", "GLM-5.3 Flash", "light", 0.15, 0.5, 1_048_576, LOW_HIGH_MAX, GLM, ["code", "operations"]],
  ["alibaba/qwen3.8-flash", "Qwen3.8 Flash", "light", 0.15, 0.47, 991_808, [], QWEN, ["service", "content"]],
  [
    "minimax/MiniMax-M3.1-Flash",
    "MiniMax M3.1 Flash",
    "light",
    0.15,
    0.6,
    1_000_000,
    UP_TO_MAX,
    MINIMAX,
    ["service", "content"],
  ],
  // Médios: o meio-termo entre preço e raciocínio.
  [
    "anthropic/claude-sonnet-5-6",
    "Claude Sonnet 5.6",
    "medium",
    2,
    10,
    1_000_000,
    UP_TO_MAX,
    CLAUDE,
    ["service", "sales", "content", "analysis", "documents", "code", "operations"],
  ],
  [
    "openai/gpt-6.1-terra",
    "GPT-6.1 Terra",
    "medium",
    1,
    5,
    922_000,
    UP_TO_MAX,
    OPENAI,
    ["service", "sales", "analysis", "code", "operations"],
    { tokens: 272_000, input: 2, output: 7.5 },
  ],
  [
    "google/gemini-3.8-flash",
    "Gemini 3.8 Flash",
    "medium",
    0.75,
    3.75,
    1_048_576,
    UP_TO_HIGH,
    GEMINI,
    ["service", "content", "documents", "operations"],
  ],
  [
    "xai/grok-4.3",
    "Grok 4.3",
    "medium",
    1.25,
    2.5,
    1_000_000,
    [],
    XAI,
    ["sales", "analysis"],
    { tokens: 200_000, input: 2.5, output: 5 },
  ],
  [
    "mistral/mistral-medium-latest",
    "Mistral Medium",
    "medium",
    1.5,
    7.5,
    262_144,
    [],
    MISTRAL,
    ["service", "content", "documents"],
  ],
  [
    "mistral/mistral-large-latest",
    "Mistral Large",
    "medium",
    0.7,
    2.1,
    1_048_576,
    UP_TO_HIGH,
    MISTRAL,
    ["content", "documents", "operations"],
  ],
  ["deepseek/deepseek-v4-pro", "DeepSeek V4 Pro", "medium", 1.32, 3.96, 1_000_000, [], DEEPSEEK, ["analysis", "code"]],
  ["moonshot/kimi-k2.6", "Kimi K2.6", "medium", 0.95, 4, 262_144, [], KIMI, ["documents", "code"]],
  ["zai/glm-5.3", "GLM-5.3", "medium", 1.4, 4.4, 1_000_000, LOW_HIGH_MAX, GLM, ["code", "operations"]],
  [
    "minimax/MiniMax-M3",
    "MiniMax M3",
    "medium",
    0.3,
    1.2,
    1_000_000,
    [],
    MINIMAX,
    ["sales", "content"],
    { tokens: 512_000, input: 0.6, output: 2.4 },
  ],
  // Fortes: erro de raciocínio sai caro.
  [
    "anthropic/claude-opus-5-5",
    "Claude Opus 5.5",
    "strong",
    4,
    20,
    1_000_000,
    UP_TO_MAX,
    CLAUDE,
    ["service", "sales", "content", "analysis", "documents", "code", "operations"],
  ],
  [
    "anthropic/claude-opus-5-6",
    "Claude Opus 5.6",
    "strong",
    4,
    20,
    1_000_000,
    UP_TO_MAX,
    CLAUDE,
    ["service", "sales", "content", "analysis", "documents", "code", "operations"],
  ],
  [
    "openai/gpt-6.2-sol",
    "GPT-6.2 Sol",
    "strong",
    2,
    10,
    922_000,
    UP_TO_MAX,
    OPENAI,
    ["service", "sales", "analysis", "code", "operations"],
    { tokens: 272_000, input: 4, output: 15 },
  ],
  [
    "google/gemini-4-hydrogen",
    "Gemini 4 Hydrogen",
    "strong",
    1.5,
    7.5,
    1_048_576,
    ["low", "medium", "high", "xhigh"],
    GEMINI,
    ["content", "analysis", "documents", "operations"],
  ],
  [
    "xai/grok-4.7",
    "Grok 4.7",
    "strong",
    2,
    6,
    500_000,
    [],
    XAI,
    ["sales", "analysis"],
    { tokens: 200_000, input: 4, output: 12 },
  ],
  ["moonshot/kimi-k3.1-pro", "Kimi K3.1 Pro", "strong", 2, 10, 1_048_576, LOW_HIGH_MAX, KIMI, ["documents", "code"]],
  ["alibaba/qwen3.8-max", "Qwen3.8 Max", "strong", 2, 6, 991_808, [], QWEN, ["content", "analysis", "documents"]],
  // Mais fortes: só quando a pessoa pede.
  [
    "anthropic/claude-fable-5-2",
    "Claude Fable 5.2",
    "strongest",
    8,
    40,
    1_000_000,
    UP_TO_MAX,
    CLAUDE,
    ["analysis", "documents", "code"],
  ],
  [
    "openai/gpt-6.2-astra",
    "GPT-6.2 Astra",
    "strongest",
    8,
    40,
    922_000,
    UP_TO_MAX,
    OPENAI,
    ["analysis", "code"],
    { tokens: 272_000, input: 16, output: 60 },
  ],
  [
    "google/gemini-4-neon",
    "Gemini 4 Neon",
    "strongest",
    3,
    15,
    1_048_576,
    ["low", "medium", "high", "xhigh"],
    GEMINI,
    ["analysis", "documents"],
  ],
  [
    "google/gemini-4-carbon",
    "Gemini 4 Carbon",
    "strongest",
    4,
    20,
    1_048_576,
    UP_TO_HIGH,
    GEMINI,
    ["analysis", "documents", "code"],
  ],
];

/** O fornecedor exige guardar os dados por 30 dias; a pessoa precisa saber antes de escolher. */
const RETENTION = new Set(["anthropic/claude-opus-5-6", "anthropic/claude-fable-5-2"]);

export const MODEL_CATALOG: readonly ModelEntry[] = ROWS.map(
  ([id, name, cls, input, output, contextTokens, efforts, source, fits, long]) => ({
    id,
    vendor: id.slice(0, id.indexOf("/")),
    name,
    class: cls,
    price: { input, output, ...(long === undefined ? {} : { long }) },
    contextTokens,
    fits,
    efforts,
    source,
    ...(RETENTION.has(id) ? { note: "retention_30d" as const } : {}),
  }),
);
