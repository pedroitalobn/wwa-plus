# Implementation Plan: Criação guiada

**Branch**: `138-criacao-guiada` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

## Summary
Núcleo `builder/` (rascunho pelas regras em pt-BR, en e es; rascunho por modelo com validação; teste), ferramentas MCP no harness a partir
de `wwa_run_resources`, `McpGateway.callTool` e renovação de token, catálogo de apps no adaptador e a tela `/new-agent`.

## Decisões (research)
- **R1 · Regras primeiro.** O rascunho pelas regras sempre existe; o modelo só melhora. Assim a criação funciona sem chave e em teste.
- **R2 · Três perguntas fixas.** Para quem trabalha, o que faz sozinho e como trabalha (estilo, que é o time de modelos). Poucas, com
  sugestão pela área: respondê-las é opcional.
- **R3 · Volta do login.** O retorno do OAuth já existe (spec 127); o rascunho fica no armazenamento da sessão do navegador e a página de
  retorno volta para ele.
- **R4 · Nome da ferramenta.** `app_<conexão>_<tool>`, até 64 caracteres, sem colisão com as do harness.
- **R5 · agentes.chat e OpenBot.** Ideias aproveitadas: modelo, teto e responsável por agente; servidor MCP conectado uma vez e liberado
  por agente. Nenhum código.

## Portões
`pnpm validate` · banco · servidor MCP de teste chamado pelo agente · e2e.
