# Contrato `DesktopBridge`

Definido em `packages/contracts/src/desktop.ts` (tipo + esquema Zod). Exposto pelo `preload` do desktop em `window.wwa` via `contextBridge`.

| Método | Entrada | Saída |
|---|---|---|
| `getRuntimeInfo()` | nenhuma | `{ platform: "darwin" \| "win32" \| "linux", appVersion: string, locale: string }` |

Regras: a interface só fala com o host por esta ponte; a ponte não expõe `ipcRenderer` nem módulos do Node; o host valida tudo que recebe.
