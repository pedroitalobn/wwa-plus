# Progresso da spec 133 · Diretório de membros, times e departamentos (fase E1)

## Feito (T001–T008)
- Migração `0005_directory.sql`: `members` (pessoa ou agente; agente com pessoa responsável obrigatória), `departments` em árvore (gatilho
  recusa ciclo), `teams`, `team_memberships` (só pessoas lideram, garantido por FK composta membro + tipo), gatilho que mantém a pessoa
  no diretório ao entrar e sair da organização, `visibility_rule` da organização (`team` | `open`).
- Régua de visibilidade no banco: `wwa_sees_author` na política de `notes` (própria, mesmo time, líder do departamento ou de um acima,
  régua aberta, ou `wwa.sees_all` ligado pela aplicação quando `authz.can(visibility.all)`).
- Permissões `teams.manage` e `visibility.all` (dona e Admin); programas do core, provedor Postgres, contrato `directory.get`,
  `departments.*`, `teams.*`, `memberships.*`, `organizations.setVisibilityRule`, todas em `ROUTE_ACCESS` e no teste do roteador.
- Tela Acessos ganha "Departamentos e times" (árvore, líderes, colocar no time, régua da organização).

## Verificação
| E1-007 · passo | Resultado |
|---|---|
| Criar departamentos e times e colocar pessoas | ✅ e2e pela tela (departamento, time, Caio como membro e Duda como líder) |
| Entrar como membro de um time e ver só o que a régua permite | ✅ e2e: Duda não vê a anotação do Caio; no mesmo time vê; fora do time some na requisição seguinte. Testes de banco: nem lendo `notes` direto com o papel da aplicação ela vê; o líder do departamento acima vê; sem a regra na política o teste falha |

Também: agente sem responsável e agente como líder recusados pelo banco; outra organização não lê nem escreve departamentos.

## Achados
- A régua padrão é `team` (doc 06 F3). Muda o que membros comuns veem nas anotações: antes viam todas do workspace. Dona e Admin continuam
  vendo tudo (`visibility.all`), e a organização pode escolher a régua aberta na tela Acessos.
- Ambiente de e2e local: `APP_DATABASE_URL` e `AUTH_DATABASE_URL` têm padrão no banco `wwa`. Para rodar os e2e num banco à parte, as três
  URLs precisam apontar para ele (só `DATABASE_URL` não basta).

## Falta (fase E5 desta spec)
- Perfil completo do agente, "trabalha para", interseção de permissões quando o agente age a pedido de alguém, passagem quando o
  responsável sai. Telas de convivência ficam na spec 134.
