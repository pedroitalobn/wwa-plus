# Tasks: Servidor MCP do WWA+ (E2-006)

- [x] T001 Migração `packages/db/migrations/0034_mcp_server.sql`: clientes, pedidos de acesso, conexões, tokens, pedidos e agente parado
- [x] T002 Núcleo em `packages/core/src/clients/` com testes, e o armazenamento em memória e Postgres
- [x] T003 Contratos `clients.*` e `emergency.*` em `packages/contracts/src/clients.ts`, permissões em `apps/api/src/access.ts`
- [x] T004 Protocolo em `packages/adapters/src/providers/mcp/server/index.ts`
- [x] T005 Catálogo em `apps/api/src/mcp-tools.ts` e rotas em `apps/api/src/mcp-server.ts` e `apps/api/src/oauth.ts`
- [x] T006 Teste que chama toda ferramenta e testes de OAuth, pareamento, guarda e pedidos em `apps/api/src/mcp-server.test.ts`
- [x] T007 Telas `/authorize` e `/pair`, conexões em Desenvolvedores, pedidos na Inbox, parar e retomar agentes
- [x] T008 `wwa mcp` e `wwa mcp login` em `apps/cli/src/mcp.ts`
- [x] T009 Caminhos novos em `deploy/Caddyfile` e `apps/web/vite.config.ts`
- [x] T010 Ponta a ponta em `apps/web/e2e/mcp-server.e2e.ts`; `pnpm validate`; `progress.md`, `docs/29` e `specs/README.md`
