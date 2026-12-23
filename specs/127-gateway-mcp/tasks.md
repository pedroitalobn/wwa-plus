# Tasks: Gateway MCP (E4-005)

- [x] T001 Migração `packages/db/migrations/0016_mcp.sql` (conexões, tools, RLS)
- [x] T002 Core `mcp/`: porta, preço de desfazer, hash, programas; memória; testes
- [x] T003 Adaptador `adapters/providers/mcp/remote` com o SDK e servidor de teste com OAuth; testes
- [x] T004 Postgres; testes de banco
- [x] T005 API `mcp.*` e `/mcp/oauth/callback`; testes
- [x] T006 Tela "Conexões MCP"; e2e (sem OAuth, com OAuth, quarentena)
- [x] T007 `progress.md`, `features.json` (E4-005) só com verificação real

## Resposta de app como dado (US4, FR-006)

- [x] T008 `packages/core/src/harness/external.ts` (marcas e regra), `source` na ferramenta de app, uso em `kernel.ts` e `runner.ts`
- [x] T009 Testes: texto que imita a marca, recusa sem marca, evidência com o original, execução com app que tenta dar ordem
