# Quickstart: validar o tenancy (spec 002)

Formatos em [contracts/](contracts/) e [data-model.md](data-model.md).

## 1. Banco, migração e semente
```bash
pnpm dev            # com Docker: sobe Postgres, migra e semeia
pnpm db:migrate     # sem Docker: com DATABASE_URL apontando para um Postgres 16+
pnpm db:seed
```
Esperado: tabelas, papéis, políticas e a semente de [dev-identity.md](contracts/dev-identity.md); rodar de novo não muda nada.

## 2. Isolamento entre organizações (tela)
1. Abrir o web, "Entrar como" Ana Alfa: aparece o seletor com Alfa Varejo e Alfa Logística.
2. Criar uma anotação em Alfa Varejo → Atendimento.
3. "Entrar como" Bruno Beta: sem seletor (um só workspace), nenhuma anotação da Alfa.

## 3. Live e test
Em Atendimento, alternar para Teste: só as anotações de teste; criar uma; voltar para Live: ela não aparece.

## 4. Isolamento (API e banco)
- `notes.update` com o id de uma anotação da Alfa, como Bruno: `NOT_FOUND`, igual a um id inexistente.
- Testes de banco: `WWA_TEST_DATABASE_URL=postgres://wwa:wwa@localhost:5433/postgres pnpm --filter @wwa/adapters test`.

## 5. Auditoria
Criar, alterar e apagar uma anotação: a aba Auditoria mostra três registros; como Bruno, nenhum deles.

## 6. Tabela sem RLS
Adicionar a uma migração nova uma tabela com `organization_id` sem `FORCE ROW LEVEL SECURITY`: `pnpm validate` falha nomeando a tabela.

## 7. Ponta a ponta
```bash
pnpm e2e
```
Com banco disponível, entra como Ana e como Bruno e alterna live/test.
