---
paths:
  - "packages/db/**"
  - "packages/adapters/src/providers/database/**"
  - "packages/core/src/tenancy/**"
---

- Tabela de negócio nova: copie o molde de `notes` (colunas de tenant, FK composta, RLS com FORCE, política com membresia); ver
  `packages/db/AGENTS.md`. O `src/rls.test.ts` recusa o que faltar.
- Nunca edite uma migração aplicada: crie `NNNN_nome.sql` novo.
- Todo acesso de tenant passa por `TenancyStore.inTenant` (contexto por transação); a API nunca usa o papel dono.
- Id alheio e inexistente devolvem o mesmo `NotFound`.
