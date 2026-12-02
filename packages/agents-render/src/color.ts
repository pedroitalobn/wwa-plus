import { AREA_LOOK, type Area } from "./areas.ts";

export type Rgb = readonly [number, number, number];

/** Rampa comum a todas as áreas (design system): só a matiz muda. */
const RAMP_L = [0.2, 0.43, 0.63, 0.8, 0.92, 0.985] as const;
const RAMP_C = [0.07, 0.16, 0.19, 0.12, 0.05, 0.012] as const;

const toSrgb = (x: number) => {
  const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};

/** OKLCH → sRGB (0–255), recortado na gama. */
export function oklchToRgb(l: number, c: number, hueDeg: number): Rgb {
  const h = (hueDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toSrgb(4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1),
    toSrgb(-1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1),
    toSrgb(-0.0041960863 * l1 - 0.7034186147 * m1 + 1.7076956758 * s1),
  ];
}

/** As seis cores da rampa da área, da sombra ao brilho. */
export function areaRamp(area: Area): Rgb[] {
  const look = AREA_LOOK[area];
  return RAMP_L.map((l, i) => oklchToRgb(l, (RAMP_C[i] ?? 0) * look.chroma, look.hue));
}

export const hex = ([r, g, b]: Rgb) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** Amostra da área (L .63): o losango ao lado do nome, tags e gráficos. */
export const areaSwatch = (area: Area) => hex(areaRamp(area)[2] ?? [0, 0, 0]);

/** Cor na rampa para um tom de 0 (sombra) a 1 (brilho). */
export function rampAt(ramp: readonly Rgb[], tone: number): Rgb {
  const x = Math.min(1, Math.max(0, tone)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(x));
  const f = x - i;
  const a = ramp[i] ?? [0, 0, 0];
  const b = ramp[i + 1] ?? a;
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}
