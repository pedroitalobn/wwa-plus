# Implementation Plan: Fila de mensagens, conversas paralelas e cadeia de quem pediu (E3-008)

**Branch**: `152-fila-e-conversas` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0014_conversations.sql`: `agent_conversations`, `conversation_messages`, `agents.max_concurrency`; em `agent_runs`,
`conversation_id`, `parent_run_id` e `requester_chain` (forçados pelo banco quando quem insere é a aplicação); claim com limite por
agente, justiça por organização e histórico da conversa; `wwa_run_take_steers` (direcionamentos viram eventos `steer`);
`wwa_run_delegate` (execução filha com a cadeia); gatilho que começa o próximo turno da fila. Core: histórico e `steer` no kernel,
`delegate` e `list_members` (exige `members.read`), checagem do direito de quem começou no runner, programas das conversas e da fila.
API `conversations.*` e tela.

## Decisões (research)

- **R1 · Fila no banco, turno = execução**: cada mensagem enviada vira uma execução da conversa; a fila guarda o que espera. O próximo
  turno nasce no banco quando o anterior termina, então funciona com qualquer trabalhador e sobrevive a quedas.
- **R2 · Direcionar pelo trabalhador**: a API só marca a mensagem; o trabalhador, dono do aluguel, grava o evento `steer` no diário antes
  de chamar o modelo. Nada escreve no diário fora do aluguel.
- **R3 · Cadeia gravada pelo banco**: inserção pela aplicação sempre começa a cadeia com a pessoa do pedido; só a função de delegação
  (papel dono) estende. O runner confere a permissão da ferramenta com `authorize` para a primeira pessoa da cadeia.
- **R4 · Justiça simples**: o claim pula agentes no limite e ordena por execuções rodando da organização, depois por idade.

## Portões

`pnpm validate` · kernel (histórico, steer) · banco (fila, próximo turno, limite, justiça, cadeia não forjável, delegação negada) · API ·
e2e (fila, reordenar, enviar agora, delegação para Ana e Caio).
