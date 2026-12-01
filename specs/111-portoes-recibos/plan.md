# Implementation Plan: Portões pelo preço de desfazer e recibos assinados (E3-003)

**Branch**: `111-portoes-recibos` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0012_approvals.sql`: tabela `run_approvals` (molde de `notes`), estado `awaiting_approval`, função do trabalhador para pedir
aprovação (para a execução e solta o aluguel), gatilho da decisão (grava o evento no diário, audita e devolve à fila), recibo auditado ao
gravar o evento `receipt`. Core: `undo` nas ferramentas, kernel com `request_approval`, `refuse_tool` e `issue_receipt`, recibos Ed25519
por WebCrypto (`harness/receipts.ts`), ferramenta de teste `send_email` (sem desfazer). Trabalhador com a chave de recibos. API
`approvals.list`/`approvals.decide` e tela.

## Decisões (research)

- **R1 · Decisão pelo diário**: a decisão vira evento `approval` no diário, gravado pelo gatilho do banco; o kernel continua função pura
  do diário, e a retomada nunca roda a ação de novo (há `tool_result`) nem perde o recibo (`issue_receipt` quando falta).
- **R2 · Ed25519 por WebCrypto** no core (sem `node:*`), chave privada só no trabalhador (`WWA_RECEIPTS_SEED`, 32 bytes em base64);
  fora de produção, semente fixa de desenvolvimento. O recibo leva a chave pública; quem confere compara com a chave publicada.
- **R3 · Uma chamada por vez** quando há portão: o kernel devolve a primeira chamada pendente acionável, para nunca rodar uma ação depois
  de um pedido ainda aberto.
- **R4 · Quem aprova = `agents.manage`** nesta fase (sem permissão nova no catálogo); regras assinadas e alçadas vêm com 047/073.

## Portões

`pnpm validate` · kernel (pedido, aprovação, recusa, recibo faltante) · recibo assina e confere, adulterado falha · banco (pedido,
decisão por RLS, retomada sem repetir a ação, auditoria) · API · e2e (recusar e aprovar pela tela).
