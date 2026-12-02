# Implementation Plan: Catálogo de conexões, saúde e saída de pessoas (E4-007)

**Branch**: `129-catalogo-conexoes` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0017_offboarding.sql` (escopo, revogada, saúde; `wwa_offboard_member`). Core: saúde na verificação, conexão pessoal,
`checkAllMcp`, `offboardMember` (autoriza `access.manage`, chama a função). API e telas. Rota de desenvolvimento `dev.addMember` (fora
de produção, pelo papel dono) para o e2e ter uma pessoa descartável.

## Decisões (research)
- **R1 · Desligar numa função do banco**: tudo ou nada na mesma transação; a função confere que a pessoa do contexto é membro e que a
  alvo não é dona nem ela mesma. A permissão (`access.manage`) é conferida antes no core, como nas outras rotas da organização.
- **R2 · Revogar apaga os tokens**: a conexão fica visível (para a auditoria e o catálogo), sem credencial nenhuma.
- **R3 · Responsabilidade nunca fica sem pessoa** (doc 34): agentes passam para quem desligou.
- **R4 · Pessoa descartável só fora de produção** (`dev.addMember`), pelo papel dono, como a lista de identidades de desenvolvimento.

## Portões
`pnpm validate` · core · banco (efeitos do desligamento, guardas) · API · e2e.
