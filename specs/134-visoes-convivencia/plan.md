# Implementation Plan: Visões de convivência (E5-007)

**Branch**: `134-visoes-convivencia` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0019_agent_members.sql`: `agents.member_id` e gatilho que cria o membro do diretório (tipo agente, responsável = quem criou);
preenche os agentes que já existem. Core `views/`: Feito para mim (pela cadeia de quem pediu), Meus agentes (pelo responsável no
diretório), atividade por membro. API e telas; a página do time usa o diretório da spec 133 com a atividade.

## Decisões (research)
- **R1 · "Para mim" = primeira pessoa da cadeia** (spec 152): inclui o que um agente delegou a outro em nome dela.
- **R2 · Responsável vem do diretório**, que já passa os agentes adiante quando a pessoa sai (spec 129).
- **R3 · Atividade separada do diretório**: a página do time junta o diretório (quem está no time) com a atividade (o que cada um faz),
  sem duplicar o modelo.

## Portões
`pnpm validate` · core · banco (membro criado pelo banco, backfill, visões) · API · e2e.
