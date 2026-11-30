# packages/contracts

Fonte única dos formatos entre superfícies (oRPC + Zod). Vale além do `AGENTS.md` da raiz.

## Regras
- Só importa `zod`, `@orpc/contract` e arquivos do próprio pacote (`pnpm check:boundaries`, regra `contratos-sem-plataforma`).
- Nada de lógica: esquemas, tipos inferidos (`z.infer`) e o objeto `contract`. A implementação fica em `apps/api` e `packages/core`.
- Nomes neutros: nunca o nome de um fornecedor num campo ou valor (constitution art. IV).
- Toda mudança de formato público atualiza no mesmo PR o `src/contract-usage.test-d.ts` e todos os consumidores; o `pnpm typecheck` aponta quem quebrou.

## Quem consome
- Web, CLI e terceiros: **só pelo `@wwa/sdk`** (`createWwaClient` e os tipos reexportados). Nenhuma superfície redeclara um tipo de resposta.
- Desktop: a ponte `DesktopBridge` e `desktopChannels` vêm daqui direto (são do host, não da API).
- API: `implement(contract)` em `apps/api/src/app.ts`.

## Como adicionar um procedimento
1. Esquemas de entrada e saída em `src/<área>.ts` e o procedimento em `<área>Contract` (`oc.input(...).output(...)`).
2. Handler em `apps/api/src/app.ts` (lógica em `packages/core`, em Effect, quando houver).
3. Teste de contrato em `apps/api/src/*.test.ts` (entrada inválida → `BAD_REQUEST` sem chegar ao handler).
4. Formato esperado em `src/contract-usage.test-d.ts`.
