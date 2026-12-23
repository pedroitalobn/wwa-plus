import type { AgentArea, ModelProvider } from "../harness/types.ts";

/**
 * Curadoria de modelos (spec 131, doc 22). Aqui só o formato e as regras; os nomes, preços e fornecedores vêm do adaptador, e o núcleo
 * nunca cita um deles.
 */
export const MODEL_CLASSES = ["light", "medium", "strong", "strongest"] as const;
export type ModelClass = (typeof MODEL_CLASSES)[number];

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export const MODEL_TEAMS = ["economy", "balanced", "quality"] as const;
export type ModelTeam = (typeof MODEL_TEAMS)[number];
export const isModelTeam = (value: string): value is ModelTeam => (MODEL_TEAMS as readonly string[]).includes(value);

/** Papéis que rodam hoje; Conselheiro e Revisão entram com a revisão cruzada (E3-007). */
export type ModelRole = "coordinator" | "executor";

/** Tipo de trabalho do agente: o que a curadoria usa para achar o modelo certo. */
export const WORK_KINDS = ["service", "sales", "content", "analysis", "documents", "code", "operations"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];
export const isWorkKind = (value: string): value is WorkKind => (WORK_KINDS as readonly string[]).includes(value);

/** Preço em US$ por milhão de tokens, que é o mesmo número em micro-dólares por token. */
export interface ModelPrice {
  readonly input: number;
  readonly output: number;
  /** Preço do pedido inteiro quando a entrada passa de `tokens`. */
  readonly long?: { readonly tokens: number; readonly input: number; readonly output: number };
}

export interface ModelEntry {
  /** `fornecedor/modelo`: a chave do catálogo e o que fica gravado no agente. */
  readonly id: string;
  readonly vendor: string;
  readonly name: string;
  readonly class: ModelClass;
  readonly price: ModelPrice;
  readonly contextTokens: number;
  /** Trabalhos em que é indicado (curadoria editorial, ainda sem medição nossa). */
  readonly fits: readonly WorkKind[];
  /** Esforços que o modelo aceita; vazio = o fornecedor decide. */
  readonly efforts: readonly Effort[];
  /** Página do fornecedor de onde veio o preço. */
  readonly source: string | null;
  /** Exigência que a pessoa precisa saber antes de escolher. */
  readonly note?: "retention_30d";
  /** Modelo de demonstração: não responde de verdade. */
  readonly simulated?: true;
}

export interface ModelVendor {
  readonly id: string;
  readonly name: string;
  /** País da sede (ISO 3166-1), para a empresa decidir onde os dados podem ir. */
  readonly country: string;
  /** Onde criar a chave. */
  readonly keyUrl: string;
  /** Uma chave que alcança modelos de vários fornecedores. */
  readonly gateway?: true;
}

/** Modelo que a chave alcança; `slug` é o nome dele nesse fornecedor. */
export interface ServedModel {
  readonly id: string;
  readonly slug: string;
}

export interface ModelCredential {
  readonly vendor: string;
  readonly key: string;
  readonly models: readonly ServedModel[];
}

export type KeyCheck =
  | { readonly status: "ok"; readonly models: readonly ServedModel[] }
  | { readonly status: "refused" }
  | { readonly status: "unreachable" };

/** Porta dos fornecedores de modelo. */
export interface ModelGateway {
  readonly vendors: readonly ModelVendor[];
  readonly catalog: readonly ModelEntry[];
  /** Chaves da instalação que valem para todos (FR-005); vazio por padrão. */
  readonly shared: readonly ModelCredential[];
  checkKey(vendor: string, key: string): Promise<KeyCheck>;
  /** Um provedor por credencial, com as entradas que ele atende. */
  providers(credentials: readonly ModelCredential[]): readonly ModelProvider[];
}

export interface ModelConnectionRecord {
  readonly id: string;
  readonly vendor: string;
  readonly keySealed: string;
  /** Últimos caracteres, para a pessoa reconhecer a chave. */
  readonly keyHint: string;
  readonly models: readonly ServedModel[];
  readonly checkedAt: Date;
  readonly createdBy: string;
  readonly createdAt: Date;
}

/** Por que este modelo: a tela traduz cada motivo. */
export type PickReason = "fits_work" | "cheapest_in_class" | "nearest_class" | "chosen" | "demo";

export interface ModelPick {
  readonly entry: ModelEntry;
  readonly role: ModelRole;
  /** `null` quando o modelo não aceita esforço. */
  readonly effort: Effort | null;
  readonly reasons: readonly PickReason[];
  /** Custo estimado de uma tarefa típica, em micro-dólares. */
  readonly taskCostMicros: number;
}

export interface WorkProfile {
  readonly area: AgentArea;
  readonly work: WorkKind;
}
