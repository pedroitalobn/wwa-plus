# Implementation Plan: Governor e Supervisor (E3-004)

**Branch**: `043-governor-supervisor` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0011_governor.sql`: colunas `budget_micros`, `spent_micros` e `escalation` em `agent_runs`, estado `escalated`; `wwa_run_append`
soma o custo dos turnos; `wwa_run_claim` devolve o teto; `wwa_run_finish` recebe a escalada. No core: preços no catálogo de modelos
(`harness/pricing.ts`), o kernel ganha `escalate` (teto e resultado repetido), o runner grava uso e custo e encerra a escalada. Ferramenta
de teste `check` (conferência que não fecha) e o modelo simulado aprende a pedir conferências. API e tela "Agentes".

## Decisões (research)

- **R1 · Governor e Supervisor no kernel, não no modelo** (doc 28: paredes fora do modelo). Como o kernel é função pura do diário, a
  decisão sobrevive à retomada (US1, cenário 3).
- **R2 · Micro-dólares inteiros** para custo e teto (sem ponto flutuante no banco); preço por modelo em US$ por milhão de tokens, que é
  igual a micro-dólares por token.
- **R3 · Assinatura repetida = nome da ferramenta + argumentos em JSON canônico (chaves ordenadas) + resultado.** Segundo resultado
  igual escala (regra do doc 28). Resultado diferente para os mesmos argumentos conta como progresso.
- **R4 · `escalated` é estado final nesta fase.** Retomar com mais orçamento ou com orientação entra com o inbox (E4-003).
- **R5 · Preço do modelo simulado é fictício** (US$ 2 e 8 por milhão de tokens), declarado no catálogo para exercitar o teto.

## Portões

`pnpm validate` · testes do kernel (teto, repetição, progresso não escala) · banco (gasto somado pelo banco, escalada gravada, retomada
decide igual) · API · e2e da tela (escalada por repetição e por teto).
