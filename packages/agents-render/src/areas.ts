/** As 18 áreas do time base e os 3 transversais (doc 26 e design system): uma área, uma forma, uma cor. */
export const AREAS = [
  "chefe",
  "atendimento",
  "vendas",
  "comercial",
  "financas",
  "inteligencia",
  "marketing",
  "logistica",
  "rh",
  "juridico",
  "ti",
  "compras",
  "administrativo",
  "sucesso",
  "producao",
  "contabil",
  "projetos",
  "qualidade",
  "assistente",
  "tarefas",
  "comunicacoes",
] as const;
export type Area = (typeof AREAS)[number];

export type ShapeId =
  | "cristal"
  | "ponto"
  | "gema"
  | "nuvem"
  | "prisma"
  | "losango"
  | "flor"
  | "capsula"
  | "gota"
  | "coluna"
  | "esmeralda"
  | "etiqueta"
  | "piramide"
  | "ovo"
  | "engrenagem"
  | "almofada"
  | "hexagono"
  | "brilhante"
  | "seixo"
  | "pilha"
  | "balao";

export interface AreaLook {
  readonly shape: ShapeId;
  /** Matiz OKLCH (graus) e fator de croma sobre a rampa comum. */
  readonly hue: number;
  readonly chroma: number;
}

export const AREA_LOOK: Readonly<Record<Area, AreaLook>> = {
  chefe: { shape: "cristal", hue: 292, chroma: 1.05 },
  atendimento: { shape: "ponto", hue: 352, chroma: 1 },
  vendas: { shape: "gema", hue: 38, chroma: 1 },
  comercial: { shape: "nuvem", hue: 228, chroma: 1 },
  financas: { shape: "prisma", hue: 75, chroma: 0.95 },
  inteligencia: { shape: "losango", hue: 255, chroma: 1 },
  marketing: { shape: "flor", hue: 318, chroma: 1 },
  logistica: { shape: "capsula", hue: 172, chroma: 0.9 },
  rh: { shape: "gota", hue: 275, chroma: 1 },
  juridico: { shape: "coluna", hue: 240, chroma: 0.6 },
  ti: { shape: "esmeralda", hue: 200, chroma: 1 },
  compras: { shape: "etiqueta", hue: 55, chroma: 1 },
  administrativo: { shape: "piramide", hue: 285, chroma: 0.32 },
  sucesso: { shape: "ovo", hue: 8, chroma: 1 },
  producao: { shape: "engrenagem", hue: 140, chroma: 0.95 },
  contabil: { shape: "almofada", hue: 92, chroma: 0.95 },
  projetos: { shape: "hexagono", hue: 212, chroma: 1 },
  qualidade: { shape: "brilhante", hue: 332, chroma: 1 },
  assistente: { shape: "seixo", hue: 118, chroma: 0.95 },
  tarefas: { shape: "pilha", hue: 158, chroma: 0.9 },
  comunicacoes: { shape: "balao", hue: 186, chroma: 0.6 },
};

export const isArea = (value: string): value is Area => (AREAS as readonly string[]).includes(value);
/** Área desconhecida (dado antigo) cai em Atendimento. */
export const areaOrDefault = (value: string | null | undefined): Area =>
  value !== null && value !== undefined && isArea(value) ? value : "atendimento";
