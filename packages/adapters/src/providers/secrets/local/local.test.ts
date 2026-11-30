import { describe, expect, it } from "vitest";
import { createLocalSecretBox, generateMasterKey } from "./index.ts";

describe("createLocalSecretBox", () => {
  const key = generateMasterKey();
  it("cifra e abre; o texto guardado não contém o segredo e muda a cada vez", async () => {
    const box = createLocalSecretBox(key);
    const a = await box.seal('{"password":"s3nha-forte"}');
    const b = await box.seal('{"password":"s3nha-forte"}');
    expect(a).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(a).not.toContain("s3nha");
    expect(a).not.toBe(b);
    expect(await box.open(a)).toBe('{"password":"s3nha-forte"}');
  });
  it("outra chave mestra não abre e adulteração é detectada", async () => {
    const sealed = await createLocalSecretBox(key).seal("x");
    await expect(createLocalSecretBox(generateMasterKey()).open(sealed)).rejects.toThrow();
    const tampered = `${sealed.slice(0, -2)}${sealed.endsWith("A") ? "B" : "A"}A`;
    await expect(createLocalSecretBox(key).open(tampered)).rejects.toThrow();
  });
  it("recusa chave mestra de tamanho errado", () => {
    expect(() => createLocalSecretBox(Buffer.alloc(16).toString("base64"))).toThrow(/32 bytes/);
  });
});
