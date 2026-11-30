---
paths:
  - "packages/adapters/**"
  - "packages/core/**"
---

- Fornecedor só em `packages/adapters/src/providers/<família>/<id>/`; o core conhece apenas portas. Ver `packages/adapters/AGENTS.md`.
- Pacote de fornecedor novo entra em `VENDOR_PACKAGES` (`tools/harness/src/boundaries.ts`) no mesmo PR.
- Lógica do core em Effect (`Effect.gen`, `tryPromise`, `timeout`, `all`, `catch`); `Effect.either` e `catchAll` não existem no Effect 4.
