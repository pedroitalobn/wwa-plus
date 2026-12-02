import type { ReactNode } from "react";

/**
 * Órbita, o símbolo da WWA (design system, "Órbita (logo)"): dois anéis de losangos em volta de um losango plano, com a base cortada
 * reta como o Ponto. Os losangos encolhem do topo para a base; os mais baixos de cada anel pousam na mesma linha (cy + .62·R). Abaixo de
 * 32px usa a versão reduzida (anéis com menos losangos, maiores, e o núcleo maior). Cores: losangos em `--text1`; núcleo #7C4DFF no
 * Roxo e #5B2BD9 no Papel (pela variável `--orbita-core`); `onGradient` deixa tudo branco.
 */
interface Dot {
  readonly x: number;
  readonly y: number;
  readonly q: number;
}

function ring(cx: number, cy: number, R: number, radius: number, r0: number, count: number): Dot[] {
  const base = cy + 0.62 * R;
  const dots: Dot[] = [];
  // Ângulo a partir do topo em que o losango de tamanho mínimo pousa na linha da base.
  const qMin = 1.25 * r0 * 0.45;
  const cosMax = Math.max(-1, Math.min(1, -(base - qMin - cy) / radius));
  const thetaMax = Math.acos(cosMax);
  const step = (2 * thetaMax) / (count - 1);
  for (let i = 0; i < count; i++) {
    const theta = -thetaMax + i * step;
    const falloff = Math.max(0.45, 1 - 0.55 * (Math.abs(theta) / thetaMax) ** 1.6);
    dots.push({ x: cx + radius * Math.sin(theta), y: cy - radius * Math.cos(theta), q: 1.25 * r0 * falloff });
  }
  return dots;
}

const diamond = (d: Dot, key: string, className: string): ReactNode => {
  const w = d.q * 0.86;
  return (
    <path
      key={key}
      className={className}
      d={`M${d.x} ${d.y - d.q}L${d.x + w} ${d.y}L${d.x} ${d.y + d.q}L${d.x - w} ${d.y}Z`}
    />
  );
};

export function Orbita({
  size = 40,
  title,
  onGradient = false,
}: {
  size?: number;
  /** Texto alternativo; sem ele o símbolo é decorativo. */
  title?: string;
  onGradient?: boolean;
}) {
  const S = 100;
  const c = S / 2;
  const R = 0.47 * S;
  const reduced = size <= 32;
  const k = reduced ? 1 / 0.66 : 1 / 0.6;
  const [r0Outer, r0Inner] = reduced ? [0.055 * S, 0.06 * S] : [0.042 * S, 0.048 * S];
  const outer = ring(c, c, R, R - r0Outer, r0Outer, reduced ? 11 : 17);
  const inner = ring(c, c, R, (R - r0Outer) / k, r0Inner, reduced ? 7 : 11);
  const coreQ = 1.25 * (reduced ? 0.15 / 1.25 : 0.105) * S;
  const core: Dot = { x: c, y: c - 0.012 * S, q: coreQ };
  const dotFill = onGradient ? "#ffffff" : "var(--text1)";
  const coreFill = onGradient ? "#ffffff" : "var(--orbita-core, #7c4dff)";
  return (
    <svg
      viewBox={`0 0 ${S} ${S}`}
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <g fill={dotFill}>
        {outer.map((d, i) => diamond(d, `o${i}`, "lg-dot"))}
        {inner.map((d, i) => diamond(d, `i${i}`, "lg-dot"))}
      </g>
      <g fill={coreFill}>{diamond(core, "core", "lg-core")}</g>
    </svg>
  );
}
