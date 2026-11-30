import { resolve } from "node:path";
import { defineConfig } from "electron-vite";

export default defineConfig({
  main: {
    build: {
      lib: { entry: resolve(import.meta.dirname, "src/main/index.ts") },
      externalizeDeps: { exclude: ["@wwa/contracts"] },
    },
  },
  preload: {
    build: {
      lib: { entry: resolve(import.meta.dirname, "src/preload/index.ts") },
      externalizeDeps: { exclude: ["@wwa/contracts"] },
      rollupOptions: { output: { format: "cjs", entryFileNames: "index.cjs" } },
    },
  },
});
