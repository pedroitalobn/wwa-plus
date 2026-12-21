import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiUrl = process.env.WWA_API_URL ?? `http://localhost:${process.env.WWA_API_PORT ?? 4310}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: Number(process.env.WWA_WEB_PORT ?? 5310),
    strictPort: true,
    proxy: {
      "/rpc": { target: apiUrl, xfwd: true },
      "/api": { target: apiUrl, xfwd: true },
      "/v1": { target: apiUrl, xfwd: true },
      "/mcp": { target: apiUrl, xfwd: true },
      "/oauth": { target: apiUrl, xfwd: true },
      "/.well-known": { target: apiUrl, xfwd: true },
    },
  },
  preview: {
    port: Number(process.env.WWA_WEB_PORT ?? 5310),
    strictPort: true,
    proxy: {
      "/rpc": { target: apiUrl, xfwd: true },
      "/api": { target: apiUrl, xfwd: true },
      "/v1": { target: apiUrl, xfwd: true },
      "/mcp": { target: apiUrl, xfwd: true },
      "/oauth": { target: apiUrl, xfwd: true },
      "/.well-known": { target: apiUrl, xfwd: true },
    },
  },
});
