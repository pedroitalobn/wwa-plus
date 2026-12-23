import type { ShapeId } from "./areas.ts";

/**
 * Geometria dos agentes (spec 119). Cada forma é uma função de distância com sinal (negativa dentro), em coordenadas com y para baixo e
 * z para quem olha. As direções vêm da espiral de Fibonacci; o ponto da superfície em cada direção sai por bisseção e a normal pelo
 * gradiente. Os pontos são calculados uma vez por forma e densidade e cortados na base plana (62% do raio abaixo do centro).
 */
export interface Dot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

export interface Geometry {
  readonly shape: ShapeId;
  readonly dots: readonly Dot[];
  /** Quantas direções foram amostradas (a escala do losango usa √(4200/N)). */
  readonly samples: number;
  /** Silhueta de frente: rotação pequena e piso de luz. */
  readonly frontFacing: boolean;
}

export const BASE_CUT = 0.62;

type Sdf = (x: number, y: number, z: number) => number;

const len = Math.hypot;
const smin = (a: number, b: number, k: number) => -k * Math.log(Math.exp(-a / k) + Math.exp(-b / k));

/** Medida de um polígono regular de n lados com raio de vértice 1 (1 na borda). */
function ngon(x: number, y: number, n: number, phase: number) {
  const r = Math.hypot(x, y);
  if (r === 0) return 0;
  const theta = Math.atan2(y, x);
  let best = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < n; k++) best = Math.max(best, Math.cos(theta - (phase + ((k + 0.5) * 2 * Math.PI) / n)));
  return (r * best) / Math.cos(Math.PI / n);
}

/** Medida de um polígono convexo que contém a origem (1 na borda). */
function polygon(vertices: readonly (readonly [number, number])[]) {
  const edges = vertices.map((a, i) => {
    const b = vertices[(i + 1) % vertices.length] ?? a;
    let nx = b[1] - a[1];
    let ny = a[0] - b[0];
    const l = Math.hypot(nx, ny);
    nx /= l;
    ny /= l;
    let h = nx * a[0] + ny * a[1];
    if (h < 0) {
      nx = -nx;
      ny = -ny;
      h = -h;
    }
    return { nx, ny, h };
  });
  return (x: number, y: number) => {
    let best = Number.NEGATIVE_INFINITY;
    for (const e of edges) best = Math.max(best, (e.nx * x + e.ny * y) / e.h);
    return best;
  };
}

/** Silhueta 2D (medida g, 1 na borda) extrudada com chanfro: as formas de frente. */
const extrude =
  (g: (x: number, y: number) => number, depth: number, bevel = 1.42): Sdf =>
  (x, y, z) => {
    const gx = g(x, y);
    const gz = Math.abs(z) / depth;
    return Math.max(gx - 1, gz - 1, (gx + gz) / bevel - 1);
  };

const rotY =
  (sdf: Sdf, angle: number): Sdf =>
  (x, y, z) =>
    sdf(x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle));
const rotX =
  (sdf: Sdf, angle: number): Sdf =>
  (x, y, z) =>
    sdf(x, y * Math.cos(angle) - z * Math.sin(angle), y * Math.sin(angle) + z * Math.cos(angle));

const octahedron = (x: number, y: number, z: number) => Math.abs(x) / 0.86 + Math.abs(y) + Math.abs(z);

const esmeralda = polygon([
  [-0.52, -1],
  [0.52, -1],
  [0.78, -0.74],
  [0.78, 0.74],
  [0.52, 1],
  [-0.52, 1],
  [-0.78, 0.74],
  [-0.78, -0.74],
]);
const etiqueta = polygon([
  [-0.98, 0],
  [-0.5, -0.6],
  [0.92, -0.6],
  [0.92, 0.6],
  [-0.5, 0.6],
]);

interface ShapeDef {
  readonly sdf: Sdf;
  readonly frontFacing?: boolean;
  /** Pontos a pular (o furo da etiqueta). */
  readonly skip?: (x: number, y: number, z: number) => boolean;
}

export const SHAPES: Readonly<Record<ShapeId, ShapeDef>> = {
  ponto: { sdf: (x, y, z) => len(x, y, z) - 1 },
  // Octaedro arredondado (a Gema da marca em 3D): mistura de L1 e L2.
  cristal: { sdf: (x, y, z) => 0.8 * octahedron(x, y, z) + 0.2 * len(x / 0.86, y, z) - 1 },
  // Octaedro com a mesa plana no alto.
  gema: { sdf: (x, y, z) => Math.max(0.84 * octahedron(x, y, z) + 0.16 * len(x / 0.86, y, z) - 1, -y - 0.52) },
  nuvem: {
    sdf: (x, y, z) =>
      smin(
        smin(len(x + 0.5, y - 0.12, z) - 0.52, len(x - 0.5, y - 0.12, z) - 0.52, 0.18),
        smin(len(x + 0.12, y + 0.22, z) - 0.62, len(x - 0.24, y + 0.02, z) - 0.6, 0.18),
        0.18,
      ),
  },
  prisma: { sdf: rotY((x, y, z) => Math.max(ngon(x, z, 6, 0) / 0.92 - 1, Math.abs(y) / 0.9 - 1), 0.25) },
  losango: { sdf: rotY((x, y, z) => ngon(x, z, 6, 0) / 0.86 + Math.abs(y) / 1.05 - 1, 0.25) },
  flor: {
    sdf: (x, y, z) => {
      const theta = Math.atan2(y, x);
      return len(x, y, z * 1.5) - (0.78 + 0.22 * (0.5 + 0.5 * Math.cos(5 * theta + Math.PI / 2)));
    },
  },
  capsula: { sdf: (x, y, z) => len(x, y - Math.min(0.36, Math.max(-0.36, y)), z) - 0.62 },
  gota: {
    sdf: (x, y, z) => {
      const g = ngon(x, z, 8, Math.PI / 8);
      let r = 0;
      if (y >= -1 && y < -0.1) r = 0.74 * ((y + 1) / 0.9) ** 0.72;
      else if (y >= -0.1) r = 0.74 * Math.sqrt(Math.max(0, 1 - ((y + 0.1) / 0.88) ** 2));
      return g - r;
    },
  },
  coluna: { sdf: (x, y, z) => Math.max(ngon(x, z, 8, Math.PI / 8) / 0.64 - 1, Math.abs(y) / 0.98 - 1) },
  esmeralda: { sdf: extrude(esmeralda, 0.36), frontFacing: true },
  etiqueta: {
    sdf: extrude(etiqueta, 0.32),
    frontFacing: true,
    skip: (x, y, z) => Math.abs(z) > 0.2 && Math.hypot(x + 0.56, y) < 0.13,
  },
  piramide: {
    sdf: rotY((x, y, z) => Math.max(Math.max(Math.abs(x), Math.abs(z)) - (0.86 * (y + 1)) / 1.62, y - 0.62), 0.55),
  },
  ovo: {
    sdf: (x, y, z) => {
      const ry = y < 0 ? 1 : 0.8;
      const r = 0.74 * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)) * (1 + 0.12 * y);
      return ngon(x, z, 8, Math.PI / 8) - r;
    },
  },
  engrenagem: {
    sdf: extrude((x, y) => {
      const tooth = Math.tanh(3 * Math.cos(8 * Math.atan2(y, x))) / Math.tanh(3);
      return Math.hypot(x, y) / (0.84 + 0.12 * tooth);
    }, 0.34),
    frontFacing: true,
  },
  almofada: {
    sdf: (x, y, z) => {
      const g = (x ** 4 + y ** 4) ** 0.25 / 0.9;
      return Math.max(g - 1, Math.abs(z) - (0.14 + 0.3 * Math.sqrt(Math.max(0, 1 - g * g))));
    },
    frontFacing: true,
  },
  hexagono: { sdf: extrude((x, y) => ngon(x, y, 6, 0), 0.36), frontFacing: true },
  brilhante: {
    sdf: rotX((x, y, z) => {
      const g = ngon(x, z, 16, 0);
      const r = y < -0.15 ? 1 - (-0.15 - y) * 1.25 : 1 - (y + 0.15) / 1.1;
      return Math.max(g - r, -y - 0.5);
    }, 0.38),
  },
  // Seixo liso e achatado, um pouco torto: companheiro discreto.
  seixo: {
    sdf: (x, y, z) => {
      const lean = y + 0.12 * x;
      return len(x * (1 + 0.1 * lean), lean / 0.62, z / 0.8) - 1;
    },
  },
  // Três lâminas arredondadas empilhadas.
  pilha: {
    sdf: (x, y, z) => {
      const slab = (Math.abs(x / 0.92) ** 5 + Math.abs(z / 0.5) ** 5) ** 0.2;
      const groove = 0.13 * Math.exp(-(((Math.abs(y) - 0.27) / 0.05) ** 2));
      const edge = Math.max(0, (Math.abs(y) - 0.62) / 0.18);
      return Math.max(slab + groove - Math.sqrt(Math.max(0, 1 - edge * edge)), Math.abs(y) - 0.8);
    },
    frontFacing: true,
  },
  // Balão de fala arredondado, com o lóbulo no canto de baixo, sem ponta.
  balao: {
    sdf: extrude((x, y) => {
      const body = (Math.abs(x / 0.98) ** 3.2 + Math.abs((y + 0.12) / 0.74) ** 3.2) ** (1 / 3.2);
      const lobe = Math.hypot((x + 0.42) / 0.36, (y - 0.42) / 0.46);
      return Math.min(body, lobe);
    }, 0.36),
    frontFacing: true,
  },
};

/** Densidade pelo tamanho (design system): 4200 grande, 2800 médio, 1500 abaixo de 120 px. */
export const densityFor = (sizePx: number) => (sizePx >= 260 ? 4200 : sizePx >= 120 ? 2800 : 1500);

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const cache = new Map<string, Geometry>();

export function geometry(shape: ShapeId, samples: number): Geometry {
  const key = `${shape}:${samples}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const def = SHAPES[shape];
  const raw: Dot[] = [];
  for (let i = 0; i < samples; i++) {
    const dy = 1 - (2 * (i + 0.5)) / samples;
    const ring = Math.sqrt(1 - dy * dy);
    const phi = i * GOLDEN;
    const dx = Math.cos(phi) * ring;
    const dz = Math.sin(phi) * ring;
    let lo = 0;
    let hi = 3;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (def.sdf(dx * mid, dy * mid, dz * mid) < 0) lo = mid;
      else hi = mid;
    }
    const x = dx * lo;
    const y = dy * lo;
    const z = dz * lo;
    if (def.skip?.(x, y, z) === true) continue;
    const e = 1e-3;
    let nx = def.sdf(x + e, y, z) - def.sdf(x - e, y, z);
    let ny = def.sdf(x, y + e, z) - def.sdf(x, y - e, z);
    let nz = def.sdf(x, y, z + e) - def.sdf(x, y, z - e);
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    raw.push({ x, y, z, nx, ny, nz });
  }
  // A forma ocupa o raio: o maior alcance em x ou y vira 1.
  let extent = 0;
  for (const d of raw) extent = Math.max(extent, Math.abs(d.x), Math.abs(d.y));
  const s = extent > 0 ? 1 / extent : 1;
  const dots = raw.map((d) => ({ ...d, x: d.x * s, y: d.y * s, z: d.z * s })).filter((d) => d.y <= BASE_CUT);
  const g: Geometry = { shape, dots, samples, frontFacing: def.frontFacing === true };
  cache.set(key, g);
  return g;
}
