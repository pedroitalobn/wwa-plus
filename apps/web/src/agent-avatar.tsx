import { type Area, drawAgent, type Expression } from "@wwa/agents-render";
import { usePreferences } from "@wwa/ui";
import { useEffect, useRef } from "react";

/**
 * Avatar animado do agente (spec 119): forma e cor da área, expressão do estado real. Um quadro só com `prefers-reduced-motion` ou
 * `still`; fora da tela não anima. O nome e o estado em texto ficam ao lado (o canvas é só a imagem, com o mesmo texto no rótulo).
 */
export function AgentAvatar({
  area,
  expression,
  label,
  size = 96,
  still = false,
}: {
  area: Area;
  expression: Expression;
  label: string;
  size?: number;
  still?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = usePreferences();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (canvas == null || ctx == null) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const animate = !still && !reduced;
    const start = performance.now();
    let frame = 0;
    let visible = true;
    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      drawAgent(ctx, size / 2, size / 2, size * 0.36, {
        area,
        expression,
        t: (now - start) / 1000,
        dark: theme === "dark",
        animate,
        sizePx: size,
      });
    };
    const loop = (now: number) => {
      draw(now);
      frame = visible ? requestAnimationFrame(loop) : 0;
    };
    if (!animate) {
      draw(start);
      return;
    }
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry?.isIntersecting ?? true;
            if (visible && frame === 0) frame = requestAnimationFrame(loop);
          });
    observer?.observe(canvas);
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [area, expression, size, still, theme]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      data-testid="agente-avatar"
      data-area={area}
      data-expression={expression}
      style={{ width: size, height: size }}
    />
  );
}
