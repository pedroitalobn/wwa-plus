# Implementation Plan: Uso de modelos (E2-008)

**Branch**: `142-uso-de-modelos` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

## Summary
`TenantTx.listModelUsage(since)` soma os turnos do diário por execução, modelo pedido e modelo que respondeu. O programa `insights` agrupa por
fornecedor (com agentes) e por modelo. O contrato ganha dois campos e a aba Consumo ganha duas tabelas.

## Decisões (research)
- **R1 · Do diário, não de tabela nova.** Cada turno já guarda tokens, custo, modelo pedido e modelo que respondeu (spec 131). O fornecedor
  é a primeira parte do id do modelo (`fornecedor/modelo`).
- **R2 · Agrupar por execução no banco e somar no núcleo**, para contar execuções sem repetir quando uma usa mais de um modelo.
- **R3 · Sem adivinhar o passado.** Turno sem modelo registrado vira `unknown`.
- **R4 · Custo pelo preço do modelo pedido**, como o orçamento da execução já faz; quando outro modelo responde, a tela mostra qual foi.

## Constitution Check
RLS em toda leitura (`inTenant`), custo de modelo separado dos créditos (ADR 074), textos nos três idiomas, sem fornecedor fora dos adaptadores.

## Portões
`pnpm validate` · núcleo e API · banco (isolamento e troca de modelo) · e2e com dois fornecedores.
