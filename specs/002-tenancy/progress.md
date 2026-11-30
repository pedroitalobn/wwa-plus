# Progresso da spec 002 · Tenancy

## Feito (T001–T027)
- Migração `0001_tenancy.sql`: Parceiro → Enterprise → Organização → Workspace com FKs compostas, tipo `environment` (`live`/`test`),
  papel `wwa_app` sem `BYPASSRLS`, funções de contexto, RLS com `FORCE` em toda tabela com `organization_id`, políticas que exigem
  membresia, privilégios mínimos (auditoria só `SELECT, INSERT`).
- Executor de migrações próprio (trava, checksum congelado), semente idempotente, `pnpm db:migrate` e `pnpm db:seed`; `pnpm dev` roda os
  dois quando o banco sobe.
- Core em Effect: `identify`, `getReach`, `resolveTenant` (único ponto da regra de acesso), anotações e auditoria na mesma transação;
  armazenamento em memória com as mesmas regras para testes.
- Provedor Postgres: contexto por transação (`set_config(..., true)`), filtro na aplicação além do RLS.
- Contrato `tenancy.context`, `notes.*`, `audit.list`, `dev.identities`; SDK envia a seleção por cabeçalhos; API traduz erros sem detalhe
  técnico; identidade de desenvolvimento só fora de produção.
- Web e desktop: barra de contexto (Entrar como, workspace só com mais de uma opção, Live/Teste sempre visível), tela do workspace com
  anotações e auditoria. CLI: `wwa contexto`.
- Verificação estática de RLS das migrações (sempre, no `validate`) e com banco real (job `banco` no CI).

## Quickstart (T027), 2026-11-30
| Passo | Resultado |
|---|---|
| 1. `db:migrate` e `db:seed` duas vezes | ✅ aqui (Postgres 16 local) e no CI (Postgres 16 de serviço): segunda vez não muda nada |
| 2. Isolamento na tela | ✅ Ana vê Alfa Varejo e Alfa Logística (3 workspaces); Bruno só Beta Serviços, sem seletor, nada da Alfa (navegador e e2e) |
| 3. Live e test | ✅ anotação de teste não aparece em live; faixa "ambiente de teste" visível (web, desktop sob Xvfb, e2e) |
| 4. API e banco | ✅ id alheio e inexistente → mesmo 404 `NOT_FOUND`; 17 testes de banco (lista, leitura, alteração, remoção, consulta direta, sem contexto, contexto não vaza no pool, FK composta, membresia exigida) |
| 5. Auditoria | ✅ criar/alterar/apagar em ordem, mesma transação, só inserção, isolada (banco, API, e2e) |
| 6. Tabela sem RLS | ✅ migração com tabela sem `FORCE` nem política faz `src/rls.test.ts` falhar com a correção |
| 7. `pnpm e2e` | ✅ 5 testes com banco; sem banco os 3 de tenancy são pulados com aviso |
| `pnpm dev` com Docker | ⏳ não verificado aqui (sem Docker); o CI cobre migração, semente e e2e com Postgres de serviço |

## Decisões
- SQL puro com `pg` e executor próprio em vez de ORM e ferramenta de migração (research.md R1, R2).
- Ordem das listas por nome (a semente cria tudo no mesmo instante).
- `check:i18n` refinado duas vezes durante a prova de CI: prosa com pontuação passou a contar como texto, e código JavaScript entre
  elementos JSX deixou de contar.

## Falta (outras specs)
- Login, sessões e `authz.can()` (spec 003/004) substituem a identidade de desenvolvimento e a regra "membro da organização".
