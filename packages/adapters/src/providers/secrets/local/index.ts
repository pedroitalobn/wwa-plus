import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { SecretBox } from "@wwa/core";

const IV = 12;
const TAG = 16;

function encrypt(key: Buffer, plain: Buffer): Buffer {
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]);
}

function decrypt(key: Buffer, packed: Buffer): Buffer {
  const iv = packed.subarray(0, IV);
  const tag = packed.subarray(packed.length - TAG);
  const body = packed.subarray(IV, packed.length - TAG);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

/**
 * Cofre local com envelope encryption (AES-256-GCM): cada segredo tem uma chave de dados própria, embrulhada pela chave mestra.
 * Formato: `v1.<chave de dados embrulhada>.<segredo cifrado>` em base64url. Em produção, a chave mestra vem do KMS (spec do cofre).
 */
export function createLocalSecretBox(masterKeyBase64: string): SecretBox {
  const master = Buffer.from(masterKeyBase64, "base64");
  if (master.length !== 32) throw new Error("WWA_SECRETS_KEY precisa ter 32 bytes em base64");
  return {
    async seal(plaintext) {
      const dataKey = randomBytes(32);
      const wrapped = encrypt(master, dataKey);
      const sealed = encrypt(dataKey, Buffer.from(plaintext, "utf8"));
      dataKey.fill(0);
      return `v1.${wrapped.toString("base64url")}.${sealed.toString("base64url")}`;
    },
    async open(sealed) {
      const [version, wrapped, body] = sealed.split(".");
      if (version !== "v1" || wrapped === undefined || body === undefined)
        throw new Error("segredo em formato desconhecido");
      const dataKey = decrypt(master, Buffer.from(wrapped, "base64url"));
      try {
        return decrypt(dataKey, Buffer.from(body, "base64url")).toString("utf8");
      } finally {
        dataKey.fill(0);
      }
    },
  };
}

/** Chave mestra nova (32 bytes em base64), para gerar o `.env` de desenvolvimento. */
export const generateMasterKey = () => randomBytes(32).toString("base64");
