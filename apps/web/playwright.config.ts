import { defineConfig } from "@playwright/test";

const apiPort = 4311;
const webPort = 5311;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: false,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: "off",
    locale: "pt-BR",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: [
    {
      command: "node ../api/src/main.ts",
      url: `http://localhost:${apiPort}/health`,
      env: { WWA_API_PORT: String(apiPort), WWA_ENV: "test" },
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
