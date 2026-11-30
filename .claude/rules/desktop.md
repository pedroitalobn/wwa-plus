---
paths:
  - "apps/desktop/**"
---

- Host em `src/main`, ponte em `src/preload`, interface na SPA: ver `apps/desktop/AGENTS.md`.
- `contextIsolation`, `sandbox` ligados e `nodeIntegration` desligado; nada de `ipcRenderer` exposto.
- Capacidade nova do host = método tipado da `DesktopBridge` em `packages/contracts/src/desktop.ts`.
