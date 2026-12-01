/**
 * As 12 expressões (design system): olhos em duas matrizes de LED 7×7 de losangos. Cada glifo tem o olho esquerdo e, quando difere, o
 * direito ("#" aceso). Trabalhando gira um anel; os olhos abertos piscam de vez em quando.
 */
export const EXPRESSIONS = [
  "feliz",
  "atento",
  "focado",
  "surpreso",
  "inspirado",
  "grato",
  "em_pausa",
  "ouvindo",
  "pensando",
  "combinado",
  "trabalhando",
  "uau",
] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export type Matrix = readonly string[];
export interface Glyph {
  readonly left: Matrix;
  readonly right: Matrix;
}

const same = (m: Matrix): Glyph => ({ left: m, right: m });
const mirror = (m: Matrix): Matrix => m.map((row) => [...row].reverse().join(""));

const OPEN: Matrix = [".......", "..###..", ".#####.", ".#####.", ".#####.", "..###..", "......."];
const CLOSED: Matrix = [".......", ".......", ".......", "#.....#", ".#####.", ".......", "......."];
const ARC: Matrix = [".......", ".......", "..###..", ".#...#.", "#.....#", ".......", "......."];
const LOOK_SIDE: Matrix = [".......", "...###.", "..#####", "..#####", "..#####", "...###.", "......."];
const LOOK_UP: Matrix = ["...###.", "..#####", "..#####", "...###.", ".......", ".......", "......."];

/** Posições do anel de Trabalhando, em volta do centro. */
export const RING: readonly (readonly [number, number])[] = [
  [3, 0],
  [5, 1],
  [6, 3],
  [5, 5],
  [3, 6],
  [1, 5],
  [0, 3],
  [1, 1],
];

const ring = (start: number): Matrix => {
  const rows = Array.from({ length: 7 }, () => [..."......."]);
  for (let k = 0; k < 3; k++) {
    const [x, y] = RING[(start + k) % RING.length] ?? [3, 3];
    const row = rows[y];
    if (row !== undefined) row[x] = "#";
  }
  return rows.map((r) => r.join(""));
};

export const GLYPHS: Readonly<Record<Expression, Glyph>> = {
  feliz: same(ARC),
  atento: same(OPEN),
  focado: same([".......", ".......", "#######", ".#####.", "..###..", ".......", "......."]),
  surpreso: same(["..###..", ".#...#.", "#.....#", "#.....#", "#.....#", ".#...#.", "..###.."]),
  inspirado: same(["...#...", "...#...", "#######", ".#####.", "..###..", ".##.##.", ".#...#."]),
  grato: same([".......", ".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."]),
  em_pausa: same(CLOSED),
  ouvindo: same(LOOK_SIDE),
  pensando: { left: LOOK_UP, right: LOOK_UP },
  combinado: { left: ARC, right: [".......", ".......", ".......", "#######", ".......", ".......", "......."] },
  trabalhando: { left: ring(0), right: ring(0) },
  uau: same([".#####.", "#######", "###.###", "##...##", "###.###", "#######", ".#####."]),
};

/** Expressões de olho aberto, que piscam no movimento. */
const BLINKS: ReadonlySet<Expression> = new Set(["atento", "ouvindo", "pensando", "focado", "uau", "surpreso"]);

/** O glifo do quadro `t` (segundos); sem movimento, sempre o quadro de repouso. */
export function glyphAt(expression: Expression, t: number, animate: boolean): Glyph {
  if (!animate) return GLYPHS[expression];
  if (expression === "trabalhando") {
    const step = Math.floor(t * 8) % RING.length;
    return { left: ring(step), right: ring(step) };
  }
  if (BLINKS.has(expression) && t % 4.2 > 4.06) return same(CLOSED);
  if (expression === "ouvindo") {
    // Olha para um lado e para o outro.
    return Math.floor(t / 2.4) % 2 === 0 ? same(LOOK_SIDE) : same(mirror(LOOK_SIDE));
  }
  return GLYPHS[expression];
}
