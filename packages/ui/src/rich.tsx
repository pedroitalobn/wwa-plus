import type { ReactNode } from "react";

/**
 * Renderiza um texto do catálogo marcando com `*assim*` a única palavra em itálico do título (design system WWA:
 * uma palavra em Newsreader itálico por título).
 */
export function Rich({ text }: { text: string }): ReactNode {
  const parts = text.split(/(\*[^*]+\*)/g).filter((part) => part.length > 0);
  return parts.map((part, index) =>
    part.startsWith("*") && part.endsWith("*") ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: as partes vêm de um texto fixo, a ordem não muda
      <em key={index} className="em">
        {part.slice(1, -1)}
      </em>
    ) : (
      part
    ),
  );
}
