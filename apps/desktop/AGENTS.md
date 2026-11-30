# apps/desktop

Electron que hospeda a mesma SPA do `apps/web`. Vale além do `AGENTS.md` da raiz.

## Três camadas, nunca misturadas
- `src/main/` (host): janela, IPC, sistema. Pode usar `electron` e `node:*`.
- `src/preload/` (ponte): expõe `window.wwa` com a interface `DesktopBridge` de `packages/contracts`, via `contextBridge`. Nada além dela.
- Interface: a SPA do web (`apps/web/src`) e um futuro `src/renderer/`. Não importa `electron`, `node:*` nem `src/main/`
  (`pnpm check:boundaries`, regra `interface-importa-host`).

## Segurança (não negociável)
- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- Nunca expor `ipcRenderer` cru; cada capacidade nova é um método tipado da `DesktopBridge` com canal em `desktopChannels`.
- Links externos abrem no navegador do sistema.

## Como adicionar uma capacidade do host
1. Método em `DesktopBridge` e canal em `desktopChannels` (`packages/contracts/src/desktop.ts`), com esquema Zod da resposta.
2. `ipcMain.handle` em `src/main/index.ts` validando a saída.
3. Exposição no `src/preload/index.ts` e teste em `src/preload/preload.test.ts`.

## Rodar
- `pnpm dev` abre o desktop quando há tela; sem tela ele é pulado com aviso.
- Build: `pnpm --filter @wwa/app-desktop build` (electron-vite; o preload sai como `out/preload/index.cjs`).
