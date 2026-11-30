import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const LINK = /\]\(([^)\s]+)\)/g;

/** Links relativos de um markdown que apontam para arquivos que não existem. */
export function brokenLinks(markdown: string, fileDir: string): string[] {
  const broken: string[] = [];
  for (const match of markdown.matchAll(LINK)) {
    const target = match[1];
    if (!target || /^(https?:|mailto:|#)/.test(target)) continue;
    const path = decodeURIComponent(target.split("#")[0] ?? "");
    if (path.length === 0) continue;
    if (!existsSync(join(fileDir, path))) broken.push(target);
  }
  return broken;
}

export function dirOf(file: string): string {
  return dirname(file);
}
