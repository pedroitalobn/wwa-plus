import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/**
 * Markdown pequeno para a resposta do agente: parágrafos, títulos, listas, código, negrito, links http(s) e links de página do Cérebro. Vira elementos do React, nunca
 * HTML cru; o que não reconhece fica como texto.
 */
export function Markdown({ text }: { text: string }) {
  return <>{blocks(text)}</>;
}

const LINK = /^https?:\/\//i;
/** O único endereço de dentro que um agente cita. */
const BRAIN_PAGE = /^\/brain\/([0-9a-f-]{36})$/i;

function inline(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\))/g).map((part, i) => {
    const key = `${i}:${part}`;
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`"))
      return (
        <code key={key} className="rounded-md bg-[var(--surface2)] px-1.5 py-0.5 text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**"))
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    const page = BRAIN_PAGE.exec(link?.[2] ?? "")?.[1];
    if (page !== undefined)
      return (
        <Link key={key} to="/brain/$id" params={{ id: page }} className="text-[var(--accent)]">
          {link?.[1]}
        </Link>
      );
    if (link?.[2] !== undefined && LINK.test(link[2]))
      return (
        <a key={key} href={link[2]} target="_blank" rel="noreferrer" className="text-[var(--accent)]">
          {link[1]}
        </a>
      );
    return part;
  });
}

const BULLET = /^\s*[-*]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;

function blocks(text: string): ReactNode[] {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const take = (test: (line: string) => boolean) => {
    const from = i;
    while (i < lines.length && test(lines[i] ?? "")) i += 1;
    return lines.slice(from, i);
  };
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const key = i;
    if (line.trim() === "") {
      i += 1;
    } else if (line.trimStart().startsWith("```")) {
      i += 1;
      const code = take((l) => !l.trimStart().startsWith("```"));
      i += 1;
      out.push(
        <pre key={key} className="m-0 overflow-x-auto rounded-[14px] bg-[var(--surface2)] p-4 text-sm">
          <code>{code.join("\n")}</code>
        </pre>,
      );
    } else if (/^#{1,6}\s+/.test(line)) {
      i += 1;
      out.push(
        <p key={key} className="m-0 font-medium">
          {inline(line.replace(/^#{1,6}\s+/, ""))}
        </p>,
      );
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const marker = BULLET.test(line) ? BULLET : NUMBER;
      const List = marker === BULLET ? "ul" : "ol";
      const items = take((l) => marker.test(l));
      out.push(
        <List key={key} className={`m-0 flex flex-col gap-1 pl-5 ${marker === BULLET ? "list-disc" : "list-decimal"}`}>
          {items.map((item, n) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: o texto é fixo, a ordem não muda
            <li key={`${n}:${item}`}>{inline(item.replace(marker, ""))}</li>
          ))}
        </List>,
      );
    } else {
      const paragraph = take(
        (l) =>
          l.trim() !== "" &&
          !l.trimStart().startsWith("```") &&
          !/^#{1,6}\s+/.test(l) &&
          !BULLET.test(l) &&
          !NUMBER.test(l),
      );
      out.push(
        <p key={key} className="m-0 whitespace-pre-wrap">
          {inline(paragraph.join("\n"))}
        </p>,
      );
    }
  }
  return out;
}
