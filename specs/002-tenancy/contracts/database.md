# Contrato do banco

## Papéis
- Dono das tabelas: o usuário de `DATABASE_URL` (migração e semente).
- `wwa_app`: `NOLOGIN NOBYPASSRLS`; a API conecta com um login membro dele (`APP_DATABASE_URL`).

## Contexto por transação
```sql
select set_config('wwa.user_id', $1, true), set_config('wwa.organization_id', $2, true),
       set_config('wwa.workspace_id', $3, true), set_config('wwa.environment', $4, true);
```
Funções: `wwa_ctx_uuid(text) returns uuid`, `wwa_ctx_env() returns environment`, `wwa_is_member(uuid) returns boolean`.

## Regras para toda tabela de negócio (checadas sem banco e com banco)
1. Colunas `partner_id`, `enterprise_id`, `organization_id`, `workspace_id`, `environment` com FK composta para `workspaces`.
2. `ALTER TABLE … ENABLE ROW LEVEL SECURITY` e `ALTER TABLE … FORCE ROW LEVEL SECURITY`.
3. Política com `USING` e `WITH CHECK` comparando as quatro colunas ao contexto e exigindo `wwa_is_member(organization_id)`.
4. Privilégios para `wwa_app` só do necessário; auditoria só `SELECT, INSERT`.

## Privilégios de `wwa_app`
| Tabela | Privilégios |
|---|---|
| `partners`, `enterprises`, `organizations`, `workspaces`, `users`, `organization_members` | `SELECT` |
| `notes` | `SELECT, INSERT, UPDATE, DELETE` |
| `audit_log` | `SELECT, INSERT` |
| `schema_migrations` | nenhum |
