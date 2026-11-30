import { describe, expect, it } from "vitest";
import { brokenLinks } from "./links.ts";

describe("brokenLinks", () => {
  it("ignora links externos e âncoras e aponta arquivos ausentes", () => {
    const md = "[a](https://x.dev) [b](#topo) [c](nao-existe.md) [d](links.ts)";
    expect(brokenLinks(md, import.meta.dirname)).toEqual(["nao-existe.md"]);
  });
});
