# Implementation Plan: Inbox, aprovações e handoff para pessoa (E4-003)

**Branch**: `015-inbox-handoff` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0015_handoff.sql`: `handled_by`/`handled_since` em `agent_conversations` com guarda de quem assume e devolve; `kind`
(`inbound`/`reply`) e estados `held`/`sent` em `conversation_messages`, com guarda de quem responde; próximo turno só com a conversa no
agente; histórico do claim com mensagens e respostas. Core: `listInbox`, `takeConversation` (cancela o turno ativo), `replyAsPerson`,
`releaseConversation` (começa o primeiro da fila); `sendMessage` segura a mensagem quando a conversa está com uma pessoa. API `inbox.*`,
tela `/inbox` com aprovações, lista, conversa, assumir, responder e devolver.

## Decisões (research)

- **R1 · Conversas da spec 152 são o inbox nesta fase**: o canal externo (Uniq) só muda de onde a mensagem vem; o handoff, a guarda e o
  histórico ficam iguais.
- **R2 · Assumir cancela o turno ativo**: a pessoa no comando não disputa a conversa com o agente.
- **R3 · Resposta da pessoa vai para o histórico do agente** como fala do assistente marcada "[pessoa]", para ele saber o que foi dito.

## Portões
`pnpm validate` · core · banco (guardas de assumir, responder e devolver; próximo turno parado; histórico) · API · e2e.
