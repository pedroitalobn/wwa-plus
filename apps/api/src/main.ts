import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import {
  APP_CATALOG,
  addDevMember,
  createBetterAuth,
  createCompanyLookup,
  createCrawl4aiScraper,
  createDevOutbox,
  createDocumentReader,
  createHttpWebhookSender,
  createLocalSecretBox,
  createMailerooSender,
  createMcpServerProtocol,
  createModelGateway,
  createNatsHealth,
  createOfficeExporter,
  createPostgresHealth,
  createPostgresTenancy,
  createRemoteMcpGateway,
  createSimulatedPayments,
  createSkillCatalog,
  createSmtpSender,
  createStripePayments,
  createUniqWhatsAppSender,
  listDevIdentities,
  parseEndpoints,
} from "@wwa/adapters";
import { type Environment, tenantHeaders } from "@wwa/contracts";
import { createReceiptSigner, DEV_RECEIPTS_SEED, dispatchWebhooks, firstIdentity } from "@wwa/core";
import { createApp } from "./app.ts";
import { authMessages } from "./emails.ts";

const env = process.env;
const port = Number(env.WWA_API_PORT ?? 4310);
const environment = (env.WWA_ENV ?? "development") as Environment;
const version =
  (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string }).version ??
  "0.0.0";

const log = (entry: Record<string, unknown>) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }));

const ownerUrl = env.DATABASE_URL ?? "postgres://wwa:wwa@localhost:5433/wwa";
const appUrl = env.APP_DATABASE_URL ?? "postgres://wwa_api:wwa_api@localhost:5433/wwa";
const production = environment === "production";
// A API só usa o papel da aplicação (sem BYPASSRLS); o dono das tabelas só lista identidades de desenvolvimento, fora de produção.
const tenancy = createPostgresTenancy(appUrl, { devUserHeader: tenantHeaders.devUser });

// Cofre: chave mestra obrigatória em produção; em desenvolvimento, o `pnpm dev` gera uma no .env.
const secretsKey = env.WWA_SECRETS_KEY;
if (production && (secretsKey === undefined || secretsKey === ""))
  throw new Error("WWA_SECRETS_KEY é obrigatória em produção");
const web =
  secretsKey && env.WWA_SCRAPER_TOKEN
    ? {
        scraper: createCrawl4aiScraper({
          url: env.WWA_SCRAPER_URL ?? "http://127.0.0.1:4320",
          token: env.WWA_SCRAPER_TOKEN,
        }),
        box: createLocalSecretBox(secretsKey),
      }
    : undefined;

// Auth (spec 003): login próprio do serviço de auth, segredo obrigatório em produção, e-mails pela caixa de saída de desenvolvimento
// até o provedor de produção ser escolhido (docs/99 #12).
const authSecret = env.WWA_AUTH_SECRET ?? (production ? "" : "segredo-de-desenvolvimento-troque-no-.env-0000");
if (authSecret.length < 32) throw new Error("WWA_AUTH_SECRET precisa ter 32 caracteres ou mais");
// E-mail (docs/99 #12): API da Maileroo quando há chave, SMTP quando há URL; um dos dois é obrigatório em produção. Fora dela, sem nenhum, a
// caixa de saída de desenvolvimento.
const mailerooKey = env.WWA_MAILEROO_API_KEY ?? "";
const smtpUrl = env.WWA_SMTP_URL ?? "";
const emailFrom = env.WWA_EMAIL_FROM ?? "";
if (production && ((mailerooKey === "" && smtpUrl === "") || emailFrom === ""))
  throw new Error("em produção defina WWA_EMAIL_FROM e WWA_MAILEROO_API_KEY (ou WWA_SMTP_URL)");
const outbox = mailerooKey === "" && smtpUrl === "" ? createDevOutbox({ log }) : undefined;
const sender = emailFrom || "WWA+ <nao-responda@localhost>";
const emailSender =
  outbox?.sender ??
  (mailerooKey !== ""
    ? createMailerooSender({
        apiKey: mailerooKey,
        from: sender,
        ...(env.WWA_MAILEROO_BASE_URL ? { baseUrl: env.WWA_MAILEROO_BASE_URL } : {}),
      })
    : createSmtpSender({ url: smtpUrl, from: sender }));
log({ level: "info", msg: "e-mail", provider: outbox ? "caixa de saída" : mailerooKey !== "" ? "maileroo" : "smtp" });
const oauth = (prefix: "GOOGLE" | "MICROSOFT") =>
  env[`${prefix}_CLIENT_ID`] && env[`${prefix}_CLIENT_SECRET`]
    ? { clientId: env[`${prefix}_CLIENT_ID`] ?? "", clientSecret: env[`${prefix}_CLIENT_SECRET`] ?? "" }
    : undefined;
// Código por celular (spec 164, docs/99 #23): WhatsApp oficial de um canal da Uniq quando há chave; senão, fora de produção, a caixa de
// saída local; em produção sem a Uniq a opção some da tela de entrar.
const uniqKey = env.WWA_UNIQ_API_KEY ?? "";
const phoneSender =
  uniqKey !== ""
    ? createUniqWhatsAppSender({
        apiKey: uniqKey,
        channelId: env.WWA_UNIQ_WHATSAPP_CHANNEL_ID ?? "",
        template: env.WWA_UNIQ_OTP_TEMPLATE ?? "",
        languages: (env.WWA_UNIQ_OTP_LANGUAGES ?? "pt_BR")
          .split(",")
          .map((code) => code.trim())
          .filter(Boolean),
        ...(env.WWA_UNIQ_WORKSPACE_ID ? { workspaceId: env.WWA_UNIQ_WORKSPACE_ID } : {}),
        ...(env.WWA_UNIQ_API_URL ? { baseUrl: env.WWA_UNIQ_API_URL } : {}),
        log,
      })
    : production
      ? undefined
      : outbox?.phone;
log({
  level: "info",
  msg: "celular",
  provider: uniqKey !== "" ? "whatsapp da uniq" : phoneSender ? "caixa de saída" : "desligado",
});
const auth = createBetterAuth({
  connectionString: env.AUTH_DATABASE_URL ?? "postgres://wwa_auth_api:wwa_auth_api@localhost:5433/wwa",
  publicUrl: env.WWA_PUBLIC_URL ?? `http://localhost:${env.WWA_WEB_PORT ?? 5310}`,
  secret: authSecret,
  production,
  email: emailSender,
  messages: authMessages,
  phone: phoneSender,
  google: oauth("GOOGLE"),
  microsoft: oauth("MICROSOFT"),
  clientIpHeader: env.WWA_CLIENT_IP_HEADER ?? "x-forwarded-for",
});

// Cobrança (spec 005): Stripe quando configurada; o simulado só fora de produção (docs/99 #14).
const publicUrl = env.WWA_PUBLIC_URL ?? `http://localhost:${env.WWA_WEB_PORT ?? 5310}`;
const simulated = production ? undefined : createSimulatedPayments({ publicUrl });
const billing =
  env.WWA_PAYMENTS === "stripe"
    ? {
        provider: createStripePayments({
          secretKey: env.WWA_STRIPE_SECRET_KEY ?? "",
          webhookSecret: env.WWA_STRIPE_WEBHOOK_SECRET,
        }),
        publicUrl,
      }
    : simulated
      ? { provider: simulated, publicUrl, simulated }
      : undefined;
if (env.WWA_PAYMENTS === "stripe" && !env.WWA_STRIPE_SECRET_KEY)
  throw new Error("WWA_STRIPE_SECRET_KEY é obrigatória com WWA_PAYMENTS=stripe");

// Webhooks de saída (spec 007): cofre para o segredo de assinatura e o despachante que envia as entregas vencidas.
const webhookBox = secretsKey ? createLocalSecretBox(secretsKey) : undefined;
const webhooks = webhookBox ? { box: webhookBox, allowInternal: !production } : undefined;
if (webhookBox) {
  const sender = createHttpWebhookSender({ allowInternal: !production });
  let running = false;
  setInterval(
    () => {
      if (running) return;
      running = true;
      dispatchWebhooks({ queue: tenancy.store.webhooks, box: webhookBox, sender })
        .catch((error: unknown) => log({ level: "error", msg: "despachante de webhooks falhou", error: String(error) }))
        .finally(() => {
          running = false;
        });
    },
    Number(env.WWA_WEBHOOK_INTERVAL_MS ?? 2000),
  ).unref();
}

// Gateway MCP (spec 127): o retorno do OAuth volta para a página da web, que chama a API com a identidade da pessoa.
const mcp = webhookBox
  ? {
      gateway: createRemoteMcpGateway({ allowInternal: !production }),
      box: webhookBox,
      redirectUri: `${publicUrl}/connections/oauth`,
    }
  : undefined;

// Modelos (spec 131): cada workspace conecta as próprias chaves. As da instalação só valem para todos com WWA_SHARED_MODEL_KEYS=true.
const models = webhookBox
  ? {
      gateway: createModelGateway({
        env,
        shareKeys: env.WWA_SHARED_MODEL_KEYS === "true",
        // Fornecedor de teste no lugar do oficial: nunca em produção, onde a chave da pessoa só vai para o dono dela.
        ...(production ? {} : { endpoints: parseEndpoints(env.WWA_MODEL_ENDPOINTS) }),
      }),
      box: webhookBox,
    }
  : undefined;
if (models) log({ level: "info", msg: "modelos", shared: models.gateway.shared.map((c) => c.vendor) });

// Chave pública dos recibos assinados pelo trabalhador (spec 111). Fora de produção, a da semente de desenvolvimento.
const receiptsPublicKey =
  env.WWA_RECEIPTS_PUBLIC_KEY ?? (production ? undefined : (await createReceiptSigner(DEV_RECEIPTS_SEED)).publicKey);

// Catálogo de skills (specs 148 e 149): link e os registros do mercado que o Batedor consulta (WWA_SKILL_REGISTRIES, separados por vírgula).
const skills = createSkillCatalog({
  allowInternal: !production,
  registries: (env.WWA_SKILL_REGISTRIES ?? "")
    .split(",")
    .map((r) => r.trim())
    .filter((r) => r !== ""),
});

const app = createApp({
  skills,
  exporter: createOfficeExporter(),
  reader: createDocumentReader(),
  companies: createCompanyLookup({ allowInternal: !production, cnpjUrl: process.env.WWA_CNPJ_API }),
  ...(receiptsPublicKey ? { receiptsPublicKey } : {}),
  ...(mcp ? { mcp } : {}),
  mcpServer: {
    protocol: createMcpServerProtocol({ version }),
    publicUrl: publicUrl.replace(/\/+$/, ""),
    clientIpHeader: env.WWA_CLIENT_IP_HEADER ?? "x-forwarded-for",
  },
  ...(models ? { models } : {}),
  apps: APP_CATALOG,
  ...(webhooks ? { webhooks } : {}),
  ...(billing ? { billing } : {}),
  auth,
  ...(outbox === undefined ? {} : { devOutbox: outbox }),
  ...(web ? { web } : {}),
  tenancy: {
    store: tenancy.store,
    identities: production ? auth.sessions : firstIdentity(auth.sessions, tenancy.devIdentities),
    devIdentities: production ? null : () => listDevIdentities(ownerUrl),
    devAddMember: production ? null : (input) => addDevMember(ownerUrl, input),
  },
  ports: [createPostgresHealth(appUrl), createNatsHealth(env.NATS_URL ?? "nats://localhost:4223")],
  config: { version, environment },
  log,
});

serve({ fetch: app.fetch, port }, (info) => log({ level: "info", msg: "api pronta", port: info.port, environment }));
