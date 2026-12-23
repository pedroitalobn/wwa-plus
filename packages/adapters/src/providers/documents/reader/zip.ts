import { inflateRawSync } from "node:zlib";
import { UnreadableFile } from "./problem.ts";

/** Teto do que um arquivo compactado pode virar quando aberto, contra "bomba" de zip. */
const MAX_ENTRY = 40_000_000;
const MAX_TOTAL = 80_000_000;
const MAX_ENTRIES = 5_000;

/** Leitor pequeno de zip (docx, xlsx e pptx são zips): só o índice, os métodos 0 e 8 e nada de zip64. */
export function openZip(bytes: Uint8Array): { names: readonly string[]; text(name: string): string | null } {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const broken = () => new UnreadableFile("broken");
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i -= 1)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw broken();
  const count = buf.readUInt16LE(end + 10);
  if (count > MAX_ENTRIES) throw new UnreadableFile("too_large");
  const entries = new Map<string, { method: number; size: number; at: number }>();
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) throw broken();
    const flags = buf.readUInt16LE(at + 8);
    if ((flags & 1) === 1) throw new UnreadableFile("protected");
    const nameLength = buf.readUInt16LE(at + 28);
    const name = buf.toString("utf8", at + 46, at + 46 + nameLength);
    entries.set(name, {
      method: buf.readUInt16LE(at + 10),
      size: buf.readUInt32LE(at + 20),
      at: buf.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  let total = 0;
  return {
    names: [...entries.keys()],
    text(name) {
      const e = entries.get(name);
      if (e === undefined) return null;
      if (e.at + 30 > buf.length || buf.readUInt32LE(e.at) !== 0x04034b50) throw broken();
      const from = e.at + 30 + buf.readUInt16LE(e.at + 26) + buf.readUInt16LE(e.at + 28);
      const data = buf.subarray(from, from + e.size);
      let out: Buffer;
      try {
        if (e.method !== 0 && e.method !== 8) throw broken();
        out = e.method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
      } catch (error) {
        throw new UnreadableFile((error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? "too_large" : "broken");
      }
      total += out.length;
      if (total > MAX_TOTAL) throw new UnreadableFile("too_large");
      return out.toString("utf8").replace(/^\ufeff/, "");
    },
  };
}
