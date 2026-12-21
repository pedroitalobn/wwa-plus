# Progresso · Spec 138 (criação guiada, E5-002)

## 2026-12-21 · Sessão de código 15

**Feito**
- T001–T002: rascunho pelas regras em pt-BR, en e es (`packages/core/src/builder/`), escrito por um modelo quando há um conectado e
  conferido antes de usar; autonomia aplicada pelo harness, não só escrita na instrução.
- T003–T004: o agente usa as ferramentas dos apps marcados para ele, com renovação do login e quarentena; catálogo de 25 apps, seis "em
  breve" por dependerem de conta nossa.
- T005–T006: `agents.draft`, `agents.try`, `agents.setConnections`, `mcp.catalog`; tela `/new-agent` com objetivo, duas perguntas já
  respondidas, modelo recomendado, apps, teste e publicação. O e2e ficou em `models.e2e.ts`, junto com o de modelos.

**Verificado**
- e2e sem chave: do objetivo à conversa; app com OAuth autorizado no meio da criação volta para a mesma proposta; o teste diz que falta
  chave em vez de fingir resposta; aprovação na própria conversa.
- e2e com o fornecedor de teste: proposta escrita pelo modelo, resposta de teste e consulta ao app do agente. SC-002 (ação sem desfazer do
  app espera aprovação) está nos testes do harness.

**Pendente**
- Qualidade da proposta com um modelo de verdade: E5-002 segue `false` até a chave (docs/99 #18).
- O login em cada app real do catálogo não foi testado; só os servidores MCP de teste.
