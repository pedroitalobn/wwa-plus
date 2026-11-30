# packages/db

Migrações SQL, semente de desenvolvimento e a verificação estática de RLS. Sem driver: quem executa SQL é o provedor
`packages/adapters/src/providers/database/postgres/`. Vale além do `AGENTS.md` da raiz.

## Regras
- Migrações em `migrations/NNNN_nome.sql`, numeradas sem buracos, só para frente. **Migração aplicada é congelada**: o executor
  recusa se o arquivo mudar (checksum); corrija com uma migração nova.
- Toda tabela de negócio segue o molde de `notes` em `0001_tenancy.sql`:
  1. colunas `partner_id`, `enterprise_id`, `organization_id`, `workspace_id`, `environment`;
  2. `foreign key (workspace_id, organization_id, enterprise_id, partner_id) references workspaces (id, organization_id, enterprise_id, partner_id)`;
  3. `enable` **e** `force row level security`;
  4. política `for all` com `using` e `with check` comparando as quatro colunas ao contexto (`wwa_ctx_uuid`, `wwa_ctx_env()`) e
     exigindo `wwa_is_member(organization_id)`;
  5. `grant` só do necessário para `wwa_app`; auditoria só `select, insert`.
- Toda alteração de dados grava em `audit_log` na mesma transação (pelo `TenantTx.appendAudit` do core).
- A semente (`seed/dev.sql`) é idempotente (ids fixos, `on conflict do nothing`) e nunca roda em produção.

## Verificações
- Sem banco, sempre: `src/rls.test.ts` aplica as regras acima a todas as migrações (`pnpm validate`).
- Com banco: `WWA_TEST_DATABASE_URL=postgres://wwa:wwa@localhost:5433/postgres pnpm --filter @wwa/adapters test` cria um banco
  temporário, migra, semeia e prova isolamento, RLS e auditoria. O CI roda no job `banco`.

## Comandos
- `pnpm db:migrate` (também garante o login da aplicação fora de produção) · `pnpm db:seed` · `pnpm dev` roda os dois quando o banco sobe.
- A API usa `APP_DATABASE_URL` (papel sem `BYPASSRLS`); migração e semente usam `DATABASE_URL` (dono).
