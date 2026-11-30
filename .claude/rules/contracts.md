---
paths:
  - "packages/contracts/**"
  - "packages/sdk/**"
  - "apps/api/**"
---

- `packages/contracts` só importa `zod` e `@orpc/contract`; ver `packages/contracts/AGENTS.md`.
- Mudou um formato público: atualize `src/contract-usage.test-d.ts` e todos os consumidores no mesmo PR.
- Web, CLI e terceiros consomem pelo `@wwa/sdk`; ninguém redeclara tipos de resposta.
- Todo procedimento novo tem teste de contrato (entrada inválida → `BAD_REQUEST` sem chegar ao handler).
