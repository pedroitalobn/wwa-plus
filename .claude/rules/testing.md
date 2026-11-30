---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/*.e2e.ts"
---

- Nunca apagar, pular ou enfraquecer um teste para ficar verde; corrija o código ou a spec.
- Unidade e contrato com Vitest ao lado do código (`*.test.ts`); ponta a ponta com Playwright em `apps/web/e2e/*.e2e.ts`.
- Testes não usam rede nem Docker; serviços reais ficam no CI ou na máquina de desenvolvimento.
- Um arquivo: `pnpm --filter <pacote> exec vitest run <arquivo>`. Tudo: `pnpm validate`.
