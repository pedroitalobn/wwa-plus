# Implementation Plan: Estrutura de Ajustes (E6-007)

**Branch**: `147-estrutura-ajustes` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0022`. Núcleo `settings/` (padrões, orçamento próprio, memória e esquecer); `createAgent` usa a área padrão quando nenhuma é
escolhida e `startRun` usa o orçamento próprio ou o padrão quando o pedido não tem teto. Ferramenta `remember` (desfazer em um clique) e a
frase "Lembre que ..." no simulado. API e telas; o hub de Ajustes filtra as seções pelas mesmas permissões do menu.

## Decisões (research)
- **R1 · "No padrão" = sem valor próprio.** O agente guarda só o que difere (`run_budget_micros` nulo segue o padrão); assim quem está no
  padrão acompanha as mudanças sem migração de dados. A área é escolhida na criação (é identidade do agente, não um parâmetro).
- **R2 · Padrões por workspace e ambiente**, como os agentes; teste e live não se misturam.
- **R3 · Esquecer sem rastro do termo.** A auditoria do "esquecer" guarda só a contagem; as memórias ficam com exclusão lógica.
- **R4 · Hub sem rotas novas de API.** As seções são calculadas na tela pelas permissões efetivas (as mesmas do menu); cada tela continua
  conferida pela API.

## Portões
`pnpm validate` · banco (padrões, orçamento, memória pelo banco, RLS) · API · e2e (seções por papel, agente novo segue o padrão, memória).
