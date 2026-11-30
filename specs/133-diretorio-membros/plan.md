# Implementation Plan: Diretório de membros, times e departamentos (E1)

**Branch**: `133-diretorio-membros` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0005_directory.sql` com `members` (pessoa ou agente), `departments` (árvore), `teams` e `team_memberships`, todos no molde de
isolamento; um gatilho mantém a linha de pessoa no diretório em sincronia com `organization_members`. A régua de visibilidade vira uma
função `wwa_sees_author(user)` (`SECURITY DEFINER`, dona `wwa_owner`) usada na política de `notes`; a aplicação liga `wwa.sees_all` quando a
pessoa tem `visibility.all` no escopo ou a organização usa a régua aberta. Core com programas de gestão (`teams.manage`), contrato
`directory.*`, seção "Departamentos e times" na tela Acessos.

## Decisões (research)

- **R1 · Diretório separado de `organization_members`**: `organization_members` continua sendo a membresia (tenancy e auth); `members` é o
  diretório do produto, que também tem agentes. Pessoa ↔ membresia por FK composta e gatilho (entra e sai junto).
- **R2 · Régua no banco**: a política de `notes` ganha `wwa_sees_author(created_by)`. Assim a régua vale para qualquer consulta, e um id fora
  dela dá `NOT_FOUND` como um id inexistente. A decisão "vê tudo" vem da aplicação (permissão do catálogo, avaliada no core) por
  `set_config('wwa.sees_all', ...)` na transação, como o resto do contexto.
- **R3 · "Só pessoas lideram" e "agente tem responsável" por restrição**: `team_memberships` guarda o tipo do membro com FK composta
  `(member_id, member_kind)` e `check (role <> 'lead' or member_kind = 'person')`; `members` tem `check` de responsável para agente.
- **R4 · Régua padrão "time"** (doc 06 F3), configurável por organização (`visibility_rule`: `team` | `open`). Dona e Admin têm
  `visibility.all`, então quem administra continua vendo tudo.
- **R5 · Árvore sem ciclo**: gatilho que sobe pelos pais e recusa se encontrar o próprio departamento; profundidade limitada (16).

## Constitution Check

| Artigo | Como cumpre | Situação |
|---|---|---|
| V · `authz.can()` único | `teams.manage`, `members.read`, `access.manage`, `visibility.all` pelo catálogo; rotas declaradas em `ROUTE_ACCESS` | ✅ |
| V · RLS | Tabelas no molde; régua dentro da política de `notes` | ✅ |
| V · Auditoria | Mudanças no diretório em `organization_audit_log` | ✅ |
| X · Global | Textos nos três catálogos | ✅ |

## Estrutura

```text
packages/db/migrations/0005_directory.sql   # members, departments, teams, team_memberships, gatilhos, wwa_sees_author, política de notes
packages/core/src/directory/                # tipos, programas (departamentos, times, participações, régua)
packages/adapters/.../postgres/              # DirectoryTx, sees_all no contexto
packages/contracts/src/directory.ts          # directory.tree, departments.*, teams.*, memberships.*, organizations.setVisibilityRule
apps/api, apps/web (/acessos: Departamentos e times)
```

## Portões

`pnpm validate` · testes de banco (régua pelo RLS, ciclos, líder pessoa, agente com responsável) · teste do roteador · e2e (Caio e Duda).

## Nota de confiança

**7/10**: mexer na política de `notes` muda o que todos veem; os testes de tenancy da spec 002 e os e2e existentes são a rede.
