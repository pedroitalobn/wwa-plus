# Implementation Plan: Execuções duráveis (E3-001)

**Branch**: `010-execucoes-duraveis` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0010_agents.sql`: `agents`, `agent_runs`, `agent_run_events` (molde de `notes`) e funções do papel `wwa_owner` para o
trabalhador (pegar com aluguel e fencing, renovar, gravar evento, terminar). Kernel no core (`harness/`): reconstrói o estado pelo diário
e dá o próximo passo; porta `ModelProvider` com o modelo simulado em `adapters/providers/models/simulated`. Trabalhador em `apps/worker`.
API e tela "Agentes".

## Decisões (research)

- **R1 · Diário de eventos como fonte da verdade** (event sourcing, como o orquestrador do t3code no doc 10): retomar = reler o diário.
  Cada passo grava `model_turn` (o que o modelo pediu) e `tool_result`; o kernel é uma função pura do diário para o próximo passo.
- **R2 · Aluguel com fencing no banco**: pegar a execução dá um token novo (contador); toda gravação confere token e prazo; quem perdeu o
  aluguel recebe recusa e para. Evita dois trabalhadores no mesmo passo.
- **R3 · Trabalhador fora da API**: processo próprio, escala separado, reinicia sem derrubar a API.
- **R4 · Modelo simulado**: determinístico, sem rede; cumpre o sandbox do doc 06 F5 e permite verificar a durabilidade sem chave de
  provedor. Os provedores reais entram na mesma porta (spec 006).

## Portões

`pnpm validate` · testes do kernel (retomada pelo diário) · testes de banco (fencing, aluguel vencido) · integração com processo do
trabalhador morto e retomado · e2e da tela.
