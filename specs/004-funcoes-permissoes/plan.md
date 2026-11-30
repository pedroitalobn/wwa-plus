# Implementation Plan: Funções, roles e permissões

**Branch**: `004-funcoes-permissoes` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

## Summary

Catálogo de permissões e roles de sistema no código (`packages/core/src/authz/`); roles customizados, funções e atribuições com escopo no
banco (`0004_authz.sql`, molde da spec 002). `authz.can()` é uma função pura sobre as concessões da pessoa (dona, atribuições, role padrão
de membro), carregadas a cada pedido; todo procedimento da API declara a permissão que exige, e um teste percorre o roteador para garantir.
A API expõe as permissões efetivas (`authz.me`) para a interface e a CLI. Tela "Acessos" para roles, funções e atribuições.

## Decisões (research)

- **R1 · Catálogo e roles de sistema no código**: imutáveis e versionados com o produto; o banco guarda só o que a organização cria. Roles
  de sistema referenciados por chave (`system:operator`), customizados por UUID.
- **R2 · Avaliação**: `effectivePermissions(grants, scope)` = união dos roles de: dona → todas; atribuições cujo escopo cobre o pedido
  (organização cobre todos os workspaces; workspace só o próprio); sem atribuição → role padrão `operator`. Sem cache entre pedidos (SC-002).
- **R3 · Ver os outros membros sem `BYPASSRLS`**: a política de `organization_members` não pode consultar a própria tabela (recursão). Papel
  `wwa_owner` (NOLOGIN, sem `BYPASSRLS`) é dono de funções `SECURITY DEFINER` (`wwa_is_member`, `wwa_shares_org`) e tem política própria
  (`to wwa_owner using (true)`); as políticas de leitura da aplicação passam a ser `to wwa_app`, então a função não reentra na política.
- **R4 · Onde decide**: no core (`authorize(ctx, permissão)`), chamado pelos programas; a API traduz `Forbidden` para `FORBIDDEN`.

## Constitution Check

| Artigo | Como cumpre | Situação |
|---|---|---|
| V · `authz.can()` único | Todo procedimento declara a permissão; teste do roteador | ✅ |
| V · RLS | Tabelas novas no molde; papel `wwa_owner` sem bypass | ✅ |
| V · Auditoria | `organization_audit_log` para roles, funções e atribuições | ✅ |
| X · Global | Nomes e descrições de permissões e roles de sistema nos catálogos | ✅ |

## Estrutura

```text
packages/db/migrations/0004_authz.sql   # roles, job_functions, job_function_roles, function_assignments; wwa_owner; políticas to wwa_app
packages/core/src/authz/                # catálogo, roles de sistema, effectivePermissions, authorize, programas de gestão
packages/adapters/.../postgres/         # grants da pessoa, CRUD de roles/funções/atribuições, diretório de membros
packages/contracts/src/authz.ts         # authz.me, authz.catalog, roles.*, functions.*, assignments.*, members.list
apps/api, apps/web (/acessos), apps/cli (wwa permissoes)
```

## Portões

`pnpm validate` · testes de banco (`WWA_TEST_DATABASE_URL`) · teste do roteador (toda rota com permissão) · e2e (Supervisor no
Atendimento vê auditoria, no E-commerce não).

## Nota de confiança

**7/10**: a troca das políticas de `organization_members` e `users` para `to wwa_app` mexe no isolamento já provado; os 20+ testes de banco
da spec 002 são a rede de segurança.
