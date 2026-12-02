import { canonicalJson } from "./kernel.ts";
import type { ActionReceipt, SignedReceipt } from "./types.ts";

/**
 * Recibos assinados (spec 111, doc 28 §4): Ed25519 sobre o JSON canônico do recibo, por WebCrypto (sem `node:*`). A chave privada fica só
 * no trabalhador; o recibo leva a chave pública para ser conferido offline.
 */
export interface ReceiptSigner {
  readonly publicKey: string;
  sign(receipt: ActionReceipt): Promise<SignedReceipt>;
}

/** Semente fixa de desenvolvimento e teste (nunca em produção: o trabalhador exige `WWA_RECEIPTS_SEED`). */
export const DEV_RECEIPTS_SEED = new Uint8Array(32).fill(42);

const PKCS8_ED25519_PREFIX = Uint8Array.from([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
]);
const toBase64Url = (bytes: Uint8Array) => {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};
const fromBase64Url = (text: string) => {
  const raw = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export async function sha256Base64Url(text: string): Promise<string> {
  return toBase64Url(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

/** Assinador a partir da semente de 32 bytes da chave Ed25519. */
export async function createReceiptSigner(seed: Uint8Array): Promise<ReceiptSigner> {
  if (seed.length !== 32) throw new Error("a semente da chave de recibos precisa de 32 bytes");
  const pkcs8 = new Uint8Array(PKCS8_ED25519_PREFIX.length + 32);
  pkcs8.set(PKCS8_ED25519_PREFIX);
  pkcs8.set(seed, PKCS8_ED25519_PREFIX.length);
  const key = await globalThis.crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, true, ["sign"]);
  const jwk = await globalThis.crypto.subtle.exportKey("jwk", key);
  const publicKey = jwk.x ?? "";
  return {
    publicKey,
    async sign(receipt) {
      const bytes = new TextEncoder().encode(canonicalJson(receipt));
      const signature = new Uint8Array(await globalThis.crypto.subtle.sign({ name: "Ed25519" }, key, bytes));
      return { receipt, signature: toBase64Url(signature), publicKey };
    },
  };
}

/** Confere um recibo com a chave pública esperada (a publicada pela plataforma, não a que veio no recibo). */
export async function verifyReceipt(signed: SignedReceipt, expectedPublicKey: string): Promise<boolean> {
  if (signed.publicKey !== expectedPublicKey) return false;
  try {
    const key = await globalThis.crypto.subtle.importKey(
      "raw",
      fromBase64Url(expectedPublicKey),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    return await globalThis.crypto.subtle.verify(
      { name: "Ed25519" },
      key,
      fromBase64Url(signed.signature),
      new TextEncoder().encode(canonicalJson(signed.receipt)),
    );
  } catch {
    return false;
  }
}
