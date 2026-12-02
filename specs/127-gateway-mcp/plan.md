# Implementation Plan: Gateway MCP (E4-005)

**Branch**: `127-gateway-mcp` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0016_mcp.sql` (conexões e tools). Core `mcp/`: porta `McpGateway` (listar tools, começar e terminar a autorização), preço de
desfazer pelas anotações, hash da definição, programas (conectar, atualizar, aceitar mudança, terminar OAuth). Adaptador com
`@modelcontextprotocol/sdk` (cliente Streamable HTTP e `auth()` com um provedor de estado em memória que o core lacra no banco), com a
guarda SSRF da spec 007. Servidor MCP de teste com OAuth mínimo para os testes e o e2e. API, retorno do OAuth e tela.

## Decisões (research)
- **R1 · SDK oficial (MIT)** para o protocolo e a autorização: descoberta RFC 9728, metadados do servidor de autorização, registro
  dinâmico e PKCE já seguem a especificação; nada de reimplementar.
- **R2 · Estado do OAuth lacrado** (verificador PKCE, cliente registrado, `state`) entre o começo e o retorno; o retorno confere o
  `state` contra a conexão.
- **R3 · Hash canônico da definição** (JSON com chaves ordenadas) para a fixação; quarentena guarda o pendente e não apaga o fixado.
- **R4 · Preço de desfazer pelas anotações MCP**: `readOnlyHint` → um clique; `destructiveHint: false` → com limpeza; resto → sem
  desfazer (o padrão de `destructiveHint` é verdadeiro).

## Portões
`pnpm validate` · core (preço, hash, quarentena) · adaptador contra o servidor de teste (com e sem OAuth) · banco · API · e2e.
