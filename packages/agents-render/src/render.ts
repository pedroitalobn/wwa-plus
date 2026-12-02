import { AREA_LOOK, type Area } from "./areas.ts";
import { areaRamp, type Rgb, rampAt } from "./color.ts";
import { type Expression, glyphAt, type Matrix } from "./glyphs.ts";
import { BASE_CUT, densityFor, geometry } from "./shapes.ts";

/**
 * O renderer (spec 119): corpo de losangos altos com luz difusa e especular, visor escuro e olhos de LED. Só usa a API do Canvas 2D, para
 * servir ao canvas da tela e a um OffscreenCanvas.
 */
export type Canvas2D = Pick<
  CanvasRenderingContext2D,
  | "save"
  | "restore"
  | "beginPath"
  | "closePath"
  | "moveTo"
  | "lineTo"
  | "ellipse"
  | "fill"
  | "createRadialGradient"
  | "createLinearGradient"
  | "fillStyle"
  | "globalAlpha"
  | "shadowBlur"
  | "shadowColor"
>;

export interface DrawOptions {
  readonly area: Area;
  readonly expression: Expression;
  /** Tempo em segundos (balanço, giro e olhos). */
  readonly t: number;
  /** Roxo (escuro) ou Papel (claro). */
  readonly dark: boolean;
  /** Para onde o agente olha, de -1 a 1. */
  readonly look?: number;
  /** `false` desenha o quadro estático (movimento reduzido, listas longas). */
  readonly animate: boolean;
  /** Tamanho do canvas em px CSS (escolhe a densidade de pontos). */
  readonly sizePx: number;
}

const LIGHT = (() => {
  const l = Math.hypot(-0.55, -0.7, 0.45);
  return [-0.55 / l, -0.7 / l, 0.45 / l] as const;
})();
const HALF = (() => {
  const h = [LIGHT[0], LIGHT[1], LIGHT[2] + 1] as const;
  const l = Math.hypot(...h);
  return [h[0] / l, h[1] / l, h[2] / l] as const;
})();
const LEVELS = 14;

const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${r},${g},${b},${a})`;
const rampCache = new Map<Area, string[]>();
function levels(area: Area): string[] {
  const hit = rampCache.get(area);
  if (hit !== undefined) return hit;
  const ramp = areaRamp(area);
  const out = Array.from({ length: LEVELS }, (_, i) => rgba(rampAt(ramp, i / (LEVELS - 1)), 1));
  rampCache.set(area, out);
  return out;
}

function diamond(c: Canvas2D, x: number, y: number, q: number, w = 0.82) {
  c.moveTo(x, y - q);
  c.lineTo(x + w * q, y);
  c.lineTo(x, y + q);
  c.lineTo(x - w * q, y);
  c.closePath();
}

export function drawAgent(c: Canvas2D, cx: number, cy: number, R: number, o: DrawOptions) {
  const look = AREA_LOOK[o.area];
  const geo = geometry(look.shape, densityFor(o.sizePx));
  const ramp = areaRamp(o.area);
  const swatch = ramp[2] ?? [128, 128, 128];
  const t = o.animate ? o.t : 0;
  const lookAt = o.look ?? 0;
  const sway =
    (geo.frontFacing ? 0.12 : 0.3) * lookAt + (o.animate ? (geo.frontFacing ? 0.06 : 0.16) * Math.sin(t * 0.6) : 0);
  const bob = o.animate ? Math.sin(t * 1.6) * 0.022 * R : 0;
  const cos = Math.cos(sway);
  const sin = Math.sin(sway);
  const amb = geo.frontFacing ? 0.3 : 0.12;

  c.save();
  // Sombra de contato sob a base plana e brilho do corpo.
  const baseY = cy + BASE_CUT * R + bob * 0.3;
  const shadow = c.createRadialGradient(cx, baseY, 0, cx, baseY, R * 0.8);
  shadow.addColorStop(0, o.dark ? "rgba(0,0,0,0.55)" : "rgba(42,12,143,0.22)");
  shadow.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = shadow;
  c.beginPath();
  c.ellipse(cx, baseY + R * 0.05, R * 0.78, R * 0.12, 0, 0, Math.PI * 2);
  c.fill();
  const glow = c.createRadialGradient(cx, cy + bob, R * 0.2, cx, cy + bob, R * 1.25);
  glow.addColorStop(0, rgba(swatch, o.dark ? 0.28 : 0.18));
  glow.addColorStop(1, rgba(swatch, 0));
  c.fillStyle = glow;
  c.beginPath();
  c.ellipse(cx, cy + bob, R * 1.25, R * 1.25, 0, 0, Math.PI * 2);
  c.fill();

  // Corpo: losangos em baldes de tom (um preenchimento por balde), de trás para a frente.
  const scale = Math.sqrt(4200 / geo.samples);
  const palette = levels(o.area);
  const back: number[][] = Array.from({ length: LEVELS }, () => []);
  const front: number[][] = Array.from({ length: LEVELS }, () => []);
  for (const d of geo.dots) {
    const x = d.x * cos + d.z * sin;
    const z = -d.x * sin + d.z * cos;
    const nx = d.nx * cos + d.nz * sin;
    const nz = -d.nx * sin + d.nz * cos;
    const ny = d.ny;
    const diff = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const lit = amb + (1 - amb) * diff;
    const spec = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2]) ** 28;
    const r = R * 0.0185 * (0.35 + 1.05 * lit + 0.6 * spec) * (0.5 + (0.5 * (nz + 1)) / 2) * scale;
    if (r < 0.45) continue;
    const tone = Math.min(1, 0.1 + 0.62 * lit + 0.55 * spec + (nz > 0 ? 0.06 : 0));
    const level = Math.round(tone * (LEVELS - 1));
    const bucket = (nz < 0 || z < -0.05 ? back : front)[level];
    bucket?.push(cx + x * R, cy + d.y * R + bob, r * 1.3);
  }
  for (const [layer, alpha] of [
    [back, 0.28],
    [front, 1],
  ] as const) {
    c.globalAlpha = alpha;
    layer.forEach((bucket, level) => {
      if (bucket.length === 0) return;
      c.fillStyle = palette[level] ?? "#888";
      c.beginPath();
      for (let i = 0; i + 2 < bucket.length; i += 3) diamond(c, bucket[i] ?? 0, bucket[i + 1] ?? 0, bucket[i + 2] ?? 0);
      c.fill();
    });
  }
  c.globalAlpha = 1;

  // Visor escuro e brilhante.
  const vx = cx + sway * R * 0.35;
  const vy = cy - 0.04 * R + bob;
  const vw = 0.56 * R;
  const vh = 0.3 * R;
  const visor = c.createLinearGradient(vx, vy - vh, vx, vy + vh);
  visor.addColorStop(0, "#2A1A5E");
  visor.addColorStop(1, "#0B0618");
  c.fillStyle = visor;
  c.beginPath();
  c.ellipse(vx, vy, vw, vh, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "rgba(255,255,255,0.10)";
  c.beginPath();
  c.ellipse(vx - vw * 0.12, vy - vh * 0.52, vw * 0.62, vh * 0.26, 0, 0, Math.PI * 2);
  c.fill();

  // Olhos: duas matrizes 7×7.
  const glyph = glyphAt(o.expression, t, o.animate);
  const cell = 0.052 * R;
  const gaze = lookAt * cell * 0.8;
  drawMatrix(c, glyph.left, vx - 0.2 * R + gaze, vy, cell);
  drawMatrix(c, glyph.right, vx + 0.2 * R + gaze, vy, cell);
  c.restore();
}

function drawMatrix(c: Canvas2D, m: Matrix, cx: number, cy: number, cell: number) {
  const x0 = cx - 3 * cell;
  const y0 = cy - 3 * cell;
  c.fillStyle = "rgba(185,164,255,0.10)";
  c.beginPath();
  m.forEach((row, y) => {
    for (let x = 0; x < 7; x++) if (row[x] !== "#") diamond(c, x0 + x * cell, y0 + y * cell, 0.26 * cell, 1);
  });
  c.fill();
  c.fillStyle = "#F7F3FF";
  c.shadowColor = "rgba(185,164,255,0.9)";
  c.shadowBlur = cell * 1.6;
  c.beginPath();
  m.forEach((row, y) => {
    for (let x = 0; x < 7; x++) if (row[x] === "#") diamond(c, x0 + x * cell, y0 + y * cell, 0.48 * cell, 1);
  });
  c.fill();
  c.shadowBlur = 0;
}
