# Regras de fronteira (`pnpm check:boundaries`)

| Id | Aplica-se a | Proibido | Correção sugerida |
|---|---|---|---|
| `fornecedor-fora-de-adapters` | Todo código fora de `packages/adapters/src/providers/<família>/<id>/` | Importar pacote de fornecedor da lista (drivers, SDKs) | Mover o uso para um provedor em `packages/adapters/src/providers/...` e expor uma porta em `packages/core` |
| `provedor-importa-provedor` | `packages/adapters/src/providers/<família>/<id>/` | Importar outro provedor | Extrair o que é comum para `packages/adapters/src/shared/` |
| `interface-importa-host` | `apps/web/src/**`, `apps/desktop/src/renderer/**`, `packages/ui/src/**` (arquivos de ferramenta como `vite.config.ts` e `e2e/` rodam no Node e ficam de fora) | `apps/desktop/src/main/**`, `electron`, `node:*` | Expor a capacidade pela `DesktopBridge` em `packages/contracts` |
| `contratos-sem-plataforma` | `packages/contracts/**` | Qualquer import que não seja `zod`, `@orpc/contract` ou arquivos do próprio pacote | Mover o código de plataforma para o app ou para `packages/core` |
| `pacote-importa-app` | `packages/**` | `apps/**` ou `@wwa/app-*` | Mover o código compartilhado para um pacote |

Cada achado sai como `arquivo:linha · regra · o que está errado · como corrigir` (FR-011, FR-031).
