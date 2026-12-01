# Implementation Plan: Mapa Vivo básico (E6-008)

**Branch**: `100-mapa-vivo` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0023`: `map_entities` (tipo e nome únicos por workspace e ambiente), `map_facts` e `map_links` com recibo (`source_kind`,
`source_id`, `run_id`) e status (aceito, proposta, recusada). Núcleo `map/` com a projeção das duas lentes (`getMap`) e as afirmações das
pessoas; ferramenta `map_propose` (desfazer em um clique: a proposta não vale até ser aceita) e a frase "Registre no mapa: ..." no simulado.
API e tela com canvas (SVG para ligações, avatares da spec 119 para os agentes) e lista.

## Decisões (research)
- **R1 · Índice de grafo no Postgres**, como o doc 25 prevê para o MVP; sem banco de grafo e sem chamar modelo para percorrer.
- **R2 · Pessoa afirma, agente propõe.** O que a pessoa anota já vale; o que o agente extrai entra como proposta com a execução como recibo.
- **R3 · Lente Trabalho pelas execuções**: citação do nome no pedido ou proposta feita pela execução, nas últimas 24 horas ou ativa. Quando
  a wiki e o Modelo Canônico existirem (E3-005), a ligação passa a vir das entidades extraídas.
- **R4 · Canvas limitado a 30 entidades** (as que têm agentes trabalhando primeiro) com filtro; a lista mostra todas.

## Portões
`pnpm validate` · banco (proposta pela função, recibo, lente Trabalho, revisão, RLS) · API · e2e.
