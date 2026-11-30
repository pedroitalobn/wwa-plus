import { join } from "node:path";
import { desktopChannels } from "@wwa/contracts";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import { buildRuntimeInfo } from "./runtime-info.ts";

/** Host do desktop: cria a janela segura, carrega a mesma SPA do web e atende a ponte. */
const webUrl = process.env.WWA_WEB_URL ?? `http://localhost:${process.env.WWA_WEB_PORT ?? 5310}`;

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1100,
    height: 800,
    title: "WWA+",
    backgroundColor: "#07060c",
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  // Links externos abrem no navegador do sistema, nunca dentro do app.
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  if (app.isPackaged) {
    void window.loadFile(join(import.meta.dirname, "../../web/index.html"));
  } else {
    // No desenvolvimento o web pode ainda estar subindo: tenta de novo até carregar.
    window.webContents.on("did-fail-load", () => setTimeout(() => void window.loadURL(webUrl), 1000));
    void window.loadURL(webUrl);
  }
}

ipcMain.handle(desktopChannels.getRuntimeInfo, () =>
  buildRuntimeInfo({ platform: process.platform, appVersion: app.getVersion(), locale: app.getLocale() }),
);

void app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
