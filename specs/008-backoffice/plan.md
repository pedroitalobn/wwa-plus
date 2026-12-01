# Implementation Plan: Backoffice (E2-007)

**Branch**: `008-backoffice` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0009_staff.sql` com `staff_members`, `staff_audit_log` e `impersonation_sessions`, e funções `SECURITY DEFINER` do papel
`wwa_owner` que conferem o staff do contexto antes de ler entre tenants (a aplicação nunca ganha `BYPASSRLS`). Core `staff/` com programas
finos e validação; contrato `adminContract` servido em `/admin/rpc` pela mesma API; app `apps/admin` (Vite + React, mesma UI e i18n);
aviso de suporte no contexto do app do cliente.

## Decisões (research)

- **R1 · Leitura entre tenants só por funções do banco** que conferem o staff: defesa em profundidade; o papel da aplicação continua sem
  acesso direto às tabelas de staff.
- **R2 · Mesma API, rota própria** (`/admin/rpc`) e mesmas identidades (sessão; identidade de desenvolvimento fora de produção); em
  produção, staff exige 2FA ligado. Realm e domínio separados ficam para a fase seguinte.
- **R3 · Impersonação = visão de leitura montada no banco** (`wwa_staff_org_view`), em vez de trocar a identidade do staff pela de um
  cliente: não há como escrever, por construção.

## Portões

`pnpm validate` · testes de banco (não staff recusado nas funções, prazo, registros) · teste do roteador do admin · e2e no app admin.
