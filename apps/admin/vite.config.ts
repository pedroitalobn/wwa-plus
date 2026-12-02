import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiUrl = process.env.WWA_API_URL ?? `http://localhost:${process.env.WWA_API_PORT ?? 4310}`;
const port = Number(process.env.WWA_ADMIN_PORT ?? 5320);
const proxy = { "/rpc": { target: apiUrl, xfwd: true }, "/admin/rpc": { target: apiUrl, xfwd: true } };

/** Backoffice (spec 008): app separado do web, com a API pela mesma origem. */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port, strictPort: true, proxy },
  preview: { port, strictPort: true, proxy },
});
