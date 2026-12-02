# Implementation Plan: Contrato de tarefa e fechamento com evidência (E3-002)

**Branch**: `110-contrato-tarefa` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0013_task_contract.sql`: `done_when`, `closing` e `evidence` em `agent_runs`; `wwa_run_claim` devolve o critério;
`wwa_run_finish` grava fechamento e evidência. Core: critério no kernel (verificação no `final`, evento `verification`, bloqueio na falha
repetida), fechamento derivado do resultado, `check` devolve OK para item conciliado. API e tela.

## Decisões (research)

- **R1 · O harness verifica, o modelo não se declara pronto** (doc 28 §2): a verificação roda no kernel sobre o diário, e o critério é
  um catálogo fechado e determinístico nesta fase (`tool` + `contains`).
- **R2 · Feedback ESPERADO × VISTO como evento do diário** (`verification`), que vira mensagem para o modelo; a retomada lê o mesmo.
- **R3 · BLOQUEADO = toda escalada**: falha repetida da verificação, resultado repetido de ferramenta e teto de gasto fecham `blocked`.
- **R4 · Sem critério = PRECISA CONFERIR**: o modelo terminou, mas nada prova; a tela deixa isso claro.

## Portões

`pnpm validate` · kernel (entregue com evidência, sem critério, feedback e bloqueio) · banco (fechamento gravado, retomada) · API · e2e.
