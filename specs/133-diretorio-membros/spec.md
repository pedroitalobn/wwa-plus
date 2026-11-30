# Feature Specification: Diretório de membros, times e departamentos (fase E1: modelo e régua de visibilidade)

**Feature Branch**: `133-diretorio-membros` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-11-30

**Status**: Draft

**Input**: feature E1-007; doc 06 §F3; doc 34 ("Modelo de dados (para a fundação)"); ADR 089 (agentes como membros); spec 004 (funções e
permissões). As telas de convivência (página do time, organograma, Feito para mim) são da spec 134 (E5–E6); o perfil completo do agente,
"trabalha para", interseção de permissões e passagem quando o responsável sai ficam para a fase E5 desta spec.

## Contexto

Até aqui todo membro de um workspace via todas as anotações dele. O plano pede outra régua: cada pessoa vê o próprio trabalho e o do seu
time; o líder do departamento vê os times do departamento e dos subdepartamentos; ver além disso é permissão explícita. E o diretório de
membros já nasce com pessoas e agentes no mesmo modelo, para não migrar quando os agentes chegarem.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Montar departamentos e times (Priority: P1)

Quem gere a organização cria departamentos em árvore (Comercial → Inside Sales), times dentro deles e coloca pessoas nos times, marcando
o líder do time e o líder do departamento.

**Independent Test**: como administradora, criar "Comercial" e o subdepartamento "Inside Sales", o time "Vendas SP" e colocar o Caio;
ver a árvore com o time e a pessoa.

**Acceptance Scenarios**:

1. **Given** uma administradora, **When** cria um departamento com um pai, **Then** ele aparece abaixo do pai.
2. **Given** um time, **When** ela coloca uma pessoa e a marca como líder, **Then** a pessoa aparece no time como líder.
3. **Given** um membro sem `teams.manage`, **When** tenta criar ou mudar departamentos e times, **Then** a API devolve `FORBIDDEN` e a tela
   não mostra os formulários.
4. **Given** um departamento com subdepartamentos ou times, **When** alguém tenta apagá-lo, **Then** é recusado.

---

### User Story 2 - Ver só o que a régua permite (Priority: P1)

Duas pessoas comuns do mesmo workspace não veem as anotações uma da outra até estarem no mesmo time; o líder do departamento vê as
anotações de quem está nos times do departamento e dos subdepartamentos; dona e Admin veem tudo.

**Independent Test**: Caio cria uma anotação; Duda (no mesmo workspace) não a vê; a administradora põe os dois no mesmo time e Duda passa
a vê-la; tirando Duda do time, some de novo.

**Acceptance Scenarios**:

1. **Given** Caio e Duda sem time em comum, **When** Duda lista as anotações, **Then** não vê as do Caio (e abrir ou apagar pelo id dá
   `NOT_FOUND`).
2. **Given** os dois no mesmo time, **Then** Duda vê as anotações do Caio.
3. **Given** Duda líder de um departamento acima do time do Caio, **Then** vê as anotações do Caio.
4. **Given** a permissão `visibility.all` (dona e Admin a têm), **Then** vê tudo do workspace.
5. **Given** a organização com a régua "aberta", **Then** todo membro vê todo o workspace (comportamento da spec 002).

### User Story 3 - Pessoas e agentes no mesmo diretório (Priority: P2)

O diretório de membros tem pessoas e agentes no mesmo modelo. Todo agente tem uma pessoa responsável; o líder de time e de departamento é
sempre uma pessoa.

**Independent Test**: no banco, criar um agente sem responsável é recusado; marcar um agente como líder é recusado.

### Edge Cases

- Toda pessoa que entra na organização ganha a sua linha no diretório (e a perde ao sair).
- Pessoa sem time: vê só o que é dela (a menos que tenha `visibility.all` ou a régua seja aberta).
- Departamento não pode ser pai de si mesmo nem formar ciclo.
- Mudar times vale na próxima requisição (sem cache).
- A auditoria do workspace continua regida por `audit.read`, não pela régua (é registro, não trabalho).

## Requirements *(mandatory)*

- **FR-001**: O diretório MUST ter membros do tipo pessoa ou agente por organização; pessoa ligada a `organization_members`; agente com
  pessoa responsável obrigatória.
- **FR-002**: Departamentos MUST formar uma árvore por organização, sem ciclos; times pertencem a um departamento.
- **FR-003**: Participações em time MUST ligar membro e time, com papel `member` ou `lead`; só pessoas lideram; um membro pode estar em
  vários times. Departamentos têm um líder opcional (pessoa).
- **FR-004**: A régua de visibilidade MUST valer no banco (RLS) para anotações: própria, de quem divide um time, de quem está em times do
  departamento que a pessoa lidera (e subdepartamentos); `visibility.all` ou a régua "aberta" da organização liberam tudo.
- **FR-005**: Gerir departamentos, times e participações MUST exigir `teams.manage`; ver o diretório, `members.read`; mudar a régua da
  organização, `access.manage`. Tudo auditado na organização.
- **FR-006**: Tabelas novas MUST seguir o isolamento da spec 002 (RLS `FORCE`, membresia).

## Success Criteria *(mandatory)*

- **SC-001**: Nenhuma anotação fora da régua chega a quem não deve, nem pela API nem lendo o banco com o papel da aplicação (teste de
  banco).
- **SC-002**: Colocar ou tirar alguém de um time muda o que vê na requisição seguinte (e2e).
- **SC-003**: Tela e API concordam: os formulários de departamentos e times só aparecem com `teams.manage`.
