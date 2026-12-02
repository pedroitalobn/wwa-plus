import { generateKeyPairSync, randomBytes } from "node:crypto";

/**
 * `node apps/api/src/secrets.ts`: gera os segredos de uma instalação nova no formato do .env de produção (docs/deploy-dokploy.md). Só
 * módulos do Node, para rodar também sem o repositório (o guia traz a mesma coisa num `docker run`). Senhas em hexadecimal para caberem
 * nas URLs do banco sem escape; o par dos recibos é Ed25519: a semente vai para o trabalhador e a chave pública, para a API. Imprime na
 * tela de quem roda: cole no Dokploy e não guarde em lugar nenhum além dele.
 */
const hex = (bytes: number) => randomBytes(bytes).toString("hex");
const receipts = generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }) as { d: string; x: string };

console.log(
  [
    `POSTGRES_PASSWORD=${hex(24)}`,
    `WWA_APP_DB_PASSWORD=${hex(24)}`,
    `WWA_AUTH_DB_PASSWORD=${hex(24)}`,
    `WWA_AUTH_SECRET=${hex(32)}`,
    `WWA_SECRETS_KEY=${randomBytes(32).toString("base64")}`,
    `WWA_RECEIPTS_SEED=${Buffer.from(receipts.d, "base64url").toString("base64")}`,
    `WWA_RECEIPTS_PUBLIC_KEY=${receipts.x}`,
  ].join("\n"),
);
