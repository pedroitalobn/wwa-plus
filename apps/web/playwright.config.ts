import { defineConfig } from "@playwright/test";

const apiPort = 4311;
const webPort = 5311;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
// Worker de raspagem (spec 156) só quando pedido: precisa de uv e do Chromium do Playwright do Python.
const withScraper = process.env.WWA_E2E_SCRAPER === "1";
const scraperPort = 4321;
const scraperToken = "token-e2e-0123456789abcdef";
const scraperEnv = withScraper
  ? {
      WWA_SCRAPER_URL: `http://127.0.0.1:${scraperPort}`,
      WWA_SCRAPER_TOKEN: scraperToken,
    }
  : {};

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: false,
  // Um arquivo por vez: os testes dividem o mesmo banco, e os de agentes sobem trabalhadores que disputam a mesma fila de execuções.
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: "off",
    locale: "pt-BR",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: [
    ...(withScraper
      ? [
          {
            command: "uv run --frozen python main.py",
            cwd: "../scraper",
            url: `http://127.0.0.1:${scraperPort}/health`,
            env: { WWA_SCRAPER_PORT: String(scraperPort), WWA_SCRAPER_TOKEN: scraperToken, WWA_ENV: "test" },
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
        ]
      : []),
    {
      command: "node ../api/src/main.ts",
      url: `http://localhost:${apiPort}/health`,
      env: {
        WWA_API_PORT: String(apiPort),
        WWA_ENV: "test",
        WWA_PUBLIC_URL: `http://localhost:${webPort}`,
        // Cofre de teste: perfis de proxy e segredos de webhook (só valores de teste).
        WWA_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"),
        WWA_WEBHOOK_INTERVAL_MS: "500",
        // Registro de skills de teste para o Batedor (spec 149).
        WWA_SKILL_REGISTRIES: "http://127.0.0.1:4333/index.json",
        // CNPJ e site de teste do onboarding (spec 105).
        WWA_CNPJ_API: "http://127.0.0.1:4334/cnpj/{cnpj}",
        // Fornecedor de modelos de teste (spec 131).
        WWA_MODEL_ENDPOINTS: "deepseek=http://127.0.0.1:4335/v1,mistral=http://127.0.0.1:4335/v1",
        ...scraperEnv,
      },
      reuseExistingServer: !process.env.CI,
    },
    // Registro de skills de teste (specs 148 e 149).
    {
      command: "node ../../packages/adapters/src/providers/skills/registry/test-server.ts 4333",
      url: "http://127.0.0.1:4333/index.json",
      reuseExistingServer: !process.env.CI,
    },
    // CNPJ e site de teste do onboarding (spec 105).
    {
      command: "node ../../packages/adapters/src/providers/companies/brasilapi/test-server.ts 4334",
      url: "http://127.0.0.1:4334/site",
      reuseExistingServer: !process.env.CI,
    },
    // Fornecedor de modelos de teste (spec 131).
    {
      command: "node ../../packages/adapters/src/providers/models/compatible/test-server.ts 4335",
      url: "http://127.0.0.1:4335/health",
      reuseExistingServer: !process.env.CI,
    },
    // Servidores MCP de teste (spec 127): um aberto e um com OAuth mínimo.
    ...[4331, 4332].map((port) => ({
      command: `node ../../packages/adapters/src/providers/mcp/remote/test-server.ts ${port}${port === 4332 ? " --auth" : ""}`,
      url: `http://127.0.0.1:${port}/.well-known/oauth-authorization-server`,
      reuseExistingServer: !process.env.CI,
    })),
    {
      // Backoffice (spec 008): app separado, mesma API.
      command: "vite --port 5321 --strictPort --bypass-lock",
      cwd: "../admin",
      url: "http://localhost:5321",
      env: { WWA_API_PORT: String(apiPort), WWA_ADMIN_PORT: "5321" },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `vite --port ${webPort} --strictPort --bypass-lock`,
      url: `http://localhost:${webPort}`,
      env: { WWA_API_PORT: String(apiPort), WWA_WEB_PORT: String(webPort) },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
