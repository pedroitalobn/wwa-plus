# Progresso · Spec 127 (gateway MCP, E4-005)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: migração `0016_mcp.sql`: `mcp_connections` (tokens e estado do OAuth lacrados pelo cofre) e `mcp_tools` (definição fixada,
  hash, preço de desfazer, quarentena com a definição pendente), no molde de `notes`.
- T002: core `mcp/`: porta `McpGateway`, preço de desfazer pelas anotações (só leitura → um clique; não destrutiva → com limpeza; resto
  → sem desfazer), hash canônico da definição, programas (conectar, terminar o OAuth conferindo o `state`, atualizar com quarentena,
  aceitar a mudança), auditoria.
- T003: adaptador com `@modelcontextprotocol/sdk` 1.32.2 (MIT): Streamable HTTP e `auth()` (RFC 9728, metadados do servidor de
  autorização, registro dinâmico, PKCE, `resource`), sobre um `fetch` com a guarda de destino interno na resolução de nome e em IP
  literal. Servidor MCP de teste com OAuth mínimo.
- T004–T006: Postgres; API `mcp.*` (`agents.manage`); tela "Conexões MCP" e a página de retorno do OAuth (`/conexoes/oauth`), que
  termina a conexão com a identidade da pessoa.

**Verificado (como uma pessoa verificaria)**
- Adaptador contra o servidor de teste: tools e anotações, OAuth completo, guarda SSRF (inclusive IP literal, que pula a resolução de
  nome).
- Banco (`src/integration/mcp.db.test.ts`): conexão aberta e com OAuth, token lacrado, fixação, quarentena, aceite, RLS.
- Navegador (`apps/web/e2e/mcp.e2e.ts`): conectar só com a URL; com OAuth, aprovar no provedor e voltar conectada; preço de desfazer de
  cada tool; mudar a descrição no servidor, atualizar e ver a quarentena com antes e depois; aceitar.

**Limites desta fase**
- As tools MCP ainda não entram no harness dos agentes (vem com os conjuntos de tools por agente, ainda na spec 127). Renovação de token
  com `refresh_token`, Client ID Metadata Document e MCP local (spec 130) ficam para depois.

## 2026-12-23 · Resposta de app marcada como dado (US4, doc 44)

**Feito**
- O resultado de app conectado chega ao modelo entre marcas com o número da chamada, e as instruções dizem que aquilo é informação, nunca
  ordem. A marca nasce na hora de montar a conversa com o modelo, então vale também para execuções que já tinham começado.

**Verificado**
- Testes do motor com um app que imita a marca e manda ignorar as regras. Com um modelo de verdade ainda não foi visto: falta a chave
  (docs/99 #18). A marca reduz o risco, não o zera; ação sem desfazer continua esperando uma pessoa.
