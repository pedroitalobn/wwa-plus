# Research: Tenancy (spec 002)

Decisões que a spec deixou para o plano. As de fundo já estão nas ADRs 008 (Postgres compartilhado + RLS) e 015 (hierarquia).

## R1 · Acesso ao banco: SQL puro com `pg`, sem ORM

- **Decisão**: consultas parametrizadas com `pg` dentro do provedor Postgres; tipos de linha escritos à mão e convertidos para os tipos do
  core na saída. O doc 04 deixava "Drizzle ou Prisma" para decidir: nenhum dos dois entra agora.
- **Por quê**: o que esta spec tem de difícil é RLS, papéis e contexto por transação, tudo SQL; um ORM esconderia exatamente isso. Prisma
  exige geração de código e motor próprio; Drizzle seria aceitável, mas são ~10 consultas (art. XIV).
- **Reavaliar**: quando houver dezenas de tabelas com consultas compostas (provável na spec 010+), Drizzle como construtor de consultas
  dentro do provedor, mantendo as migrações em SQL.

## R2 · Migrações: arquivos SQL numerados e executor próprio

- **Decisão**: `packages/db/migrations/NNNN_nome.sql`, só para frente; executor em `providers/database/postgres/migrate.ts` que cria
  `schema_migrations (version, name, checksum, applied_at)`, aplica cada arquivo pendente numa transação com `pg_advisory_xact_lock` e
  recusa se o checksum de uma migração já aplicada mudou (migração congelada, ADR 097).
- **Alternativas**: drizzle-kit, node-pg-migrate, Flyway (dependência ou JVM a mais para ~80 linhas de código).

## R3 · Papéis

- **Decisão**: a migração cria o papel de grupo `wwa_app` (`NOLOGIN NOBYPASSRLS`) e concede só o necessário. Em desenvolvimento e teste,
  `db:migrate` garante o papel de login da URL `APP_DATABASE_URL` (padrão `wwa_api`/`wwa_api`) como membro de `wwa_app`; em produção quem
  opera cria o login com senha do cofre. A API usa `APP_DATABASE_URL`; migração e semente usam `DATABASE_URL` (dono).
- **Por quê**: FR-004; nenhuma senha de produção em migração.

## R4 · Contexto de tenant no banco

- **Decisão**: variáveis `wwa.user_id`, `wwa.organization_id`, `wwa.workspace_id`, `wwa.environment` gravadas com
  `set_config(nome, valor, true)` no início de cada transação; funções `wwa_ctx_uuid(nome)` e `wwa_ctx_env()` leem com
  `nullif(current_setting(..., true), '')`.
- **Políticas**: tabelas de negócio exigem organização, workspace e ambiente do contexto **e** que a pessoa do contexto seja membro da
  organização (se a aplicação errar o contexto, o banco ainda recusa). Estrutura: `organization_members` filtra por `user_id`;
  `organizations`, `workspaces`, `enterprises` e `partners` são visíveis quando há membresia.
- **Alternativas**: um papel de banco por tenant (não escala), schema por tenant (migrações N vezes; reservado para dedicado).

## R5 · Hierarquia coerente

- **Decisão**: colunas desnormalizadas com FK composta para o nível acima (`(id, organization_id, enterprise_id, partner_id)` único em
  `workspaces`, referenciado pelas tabelas de negócio). Nada de gatilho para preencher: quem grava manda os quatro valores, e a FK recusa
  combinação inválida.

## R6 · Identidade antes do login

- **Decisão**: porta `IdentityResolver` no core; a API resolve a identidade a partir do pedido. Implementação desta spec: cabeçalho
  `x-wwa-dev-user` (UUID de uma pessoa cadastrada), aceito só quando `WWA_ENV !== "production"`; a rota `dev.identities` (lista de pessoas
  com suas organizações) idem, lida pelo papel dono. A spec 003 troca por sessão.
- **Seleção de contexto**: cabeçalhos `x-wwa-workspace` e `x-wwa-environment`, enviados pelo SDK a partir do estado da interface; a
  organização vem do workspace. O servidor confere membresia antes de abrir a transação.

## R7 · Erros

- **Decisão**: core devolve erros etiquetados (`NotFound`, `Unauthenticated`, `Unavailable`); a API traduz para `NOT_FOUND`,
  `UNAUTHORIZED` e `SERVICE_UNAVAILABLE` do oRPC, sem mensagem técnica; a interface mostra texto do catálogo pelo código.

## R8 · Testes de banco sem Docker

- **Decisão**: `describe.skipIf(!process.env.WWA_TEST_DATABASE_URL)`; cada execução cria um banco `wwa_test_<aleatório>`, migra, semeia e
  apaga no fim. No CI, job `banco` em Ubuntu com Postgres 16 de serviço define a variável (macOS e Windows não têm containers de serviço).
  Aqui, Postgres 16 local. A verificação estática das migrações (`packages/db`) roda sempre, sem banco.
