# Exemplos canônicos

Um exemplo por padrão. Em vez de cópias que envelhecem, cada exemplo é um arquivo real do repositório, compilado e testado pelo
`pnpm validate`: copie a forma dele ao criar algo novo.

| Padrão | Exemplo | O que copiar |
|---|---|---|
| Contrato (oRPC + Zod) | [packages/contracts/src/system.ts](../packages/contracts/src/system.ts) | Esquemas de entrada e saída, tipos por `z.infer`, `oc.input(...).output(...)` |
| Implementação na API | [apps/api/src/app.ts](../apps/api/src/app.ts) | `implement(contract)` e handler fino que chama o core |
| Teste de contrato | [apps/api/src/contract.test.ts](../apps/api/src/contract.test.ts) | Entrada inválida → `BAD_REQUEST` sem chegar ao handler; saída fora do esquema recusada |
| Compatibilidade de tipos | [packages/contracts/src/contract-usage.test-d.ts](../packages/contracts/src/contract-usage.test-d.ts) | Formato esperado que quebra o `typecheck` se mudar |
| Programa Effect com portas | [packages/core/src/status.ts](../packages/core/src/status.ts) | Porta como interface, `Effect.tryPromise` + `timeout` + `catch`, `Effect.all` |
| Teste do core com portas falsas | [packages/core/src/status.test.ts](../packages/core/src/status.test.ts) | Portas falsas, relógio injetado |
| Provedor de fornecedor | [packages/adapters/src/providers/database/postgres/index.ts](../packages/adapters/src/providers/database/postgres/index.ts) | Fábrica que devolve a porta; fornecedor só aqui |
| Teste de conformidade offline | [packages/adapters/src/providers/database/postgres/postgres.test.ts](../packages/adapters/src/providers/database/postgres/postgres.test.ts) | Serviço indisponível vira falha da porta |
| Texto i18n | [packages/i18n/src/catalog.pt-BR.ts](../packages/i18n/src/catalog.pt-BR.ts) e [apps/web/src/routes/status.tsx](../apps/web/src/routes/status.tsx) | Chave no catálogo, `useT()`, plural `{ one, other }`, `<Rich>` |
| Ponte do desktop | [packages/contracts/src/desktop.ts](../packages/contracts/src/desktop.ts) e [apps/desktop/src/preload/index.ts](../apps/desktop/src/preload/index.ts) | Interface tipada exposta por `contextBridge` |
| Comando da CLI | [apps/cli/src/run.ts](../apps/cli/src/run.ts) | `run(argv, io)` testável, `--json`, códigos de saída |
| Ponta a ponta | [apps/web/e2e/status.e2e.ts](../apps/web/e2e/status.e2e.ts) | API real, três idiomas, seletores por `data-testid` |
