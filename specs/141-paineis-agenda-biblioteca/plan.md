# Implementation Plan: Painéis, agenda e biblioteca (E6-005)

**Branch**: `141-paineis-agenda-biblioteca` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0024`. Núcleo `insights/`: consumo e ROI a partir das execuções e dos tokens dos turnos do modelo (eventos `model_turn`),
linha de base por área, rotinas com o cálculo da próxima vez no fuso (`schedule.ts`, Intl, acompanha horário de verão), disparo pelo
trabalhador (`fireDueRoutines`, uma vez por vencimento, mesmo com vários trabalhadores) e a biblioteca. Ferramenta `save_file` e a frase
"Salve o arquivo X com: ..." no simulado. API e as três telas.

## Decisões (research)
- **R1 · ROI = valor estimado ÷ custo estimado de modelo**, com a linha de base declarada pela empresa por área; sem linha de base, a tela
  pede para definir em vez de inventar um número.
- **R2 · Tokens vêm do diário** (uso de cada turno), não de uma tabela nova; o custo já está em `spent_micros` (governor, spec 043).
- **R3 · Próxima vez calculada no núcleo, disparo no banco.** O trabalhador lê as vencidas, calcula a próxima no fuso e chama
  `wwa_routine_fire` com a vez esperada: se outro trabalhador já disparou, nada acontece. A execução nasce como pedido de quem criou a
  rotina, com o orçamento do agente ou o padrão.
- **R4 · Arquivos de texto no banco** (até 200 KB) para o MVP; armazenamento de objetos e limite do plano entram com a spec de
  armazenamento.

## Portões
`pnpm validate` · núcleo (próxima vez em fusos e horário de verão) · banco (disparo uma vez, arquivo, tokens) · API · e2e.
