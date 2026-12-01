# Implementation Plan: Tabelas da organização (E6-006)

**Branch**: `151-tabelas-organizacao` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0021_org_tables.sql`: `org_tables` (colunas em jsonb, dono), `org_table_grants` (time, leitura ou escrita),
`org_table_rows` (dados, versão, exclusão lógica) e `org_table_row_versions`, todas no molde de `notes`; função
`wwa_run_table_insert` (dono `wwa_owner`) que confere aluguel, time com escrita do membro do agente, colunas e tipos, e grava linha,
versão e auditoria. Núcleo `tables/` com `accessOf` e `invalidValue`; ferramenta `table_insert` e frase do modelo simulado; API e tela.

## Decisões (research)
- **R1 · Escopo do workspace e ambiente.** "Da organização" no doc 31 é sobre quem usa (pessoas, agentes, mini apps); o dado fica no
  workspace e ambiente como todo dado de negócio (molde de `notes`, RLS), e o teste e o live não se misturam.
- **R2 · Acesso no núcleo, isolamento no banco.** O RLS isola o tenant; quem lê e escreve dentro dele é decidido no núcleo pelo dono e
  pelos times (mesma regra para a memória e o Postgres). O agente, sem contexto de pessoa, passa pela função do banco, que aplica a mesma
  regra pelo membro do agente no diretório.
- **R3 · Auditoria como histórico da tabela.** Cada mudança grava em `audit_log` com `target_type = 'org_table'`; a tela lê dali.
- **R4 · Desfazer: limpeza.** Inserir pelo agente é `cleanup` (gera recibo, não pede aprovação); apagar em lote, quando existir, será sem
  desfazer e passará pelo portão de aprovação.

## Portões
`pnpm validate` · RLS (inventário) · banco (acesso, versões, agente pela função) · API (fluxo completo) · e2e.
