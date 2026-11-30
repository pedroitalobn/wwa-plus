# Feature Specification: Tenancy hierárquico com isolamento por RLS

**Feature Branch**: `002-tenancy` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-11-30

**Status**: Draft

**Input**: "Tenancy hierárquico Parceiro, Enterprise, Organização, Workspace e ambientes live/test com RLS e auditoria" (backlog 002;
doc 06 §F1; doc 04 §Multi-tenancy; ADRs 008 e 015; constitution art. V)

## Contexto

A hierarquia é **Parceiro → Enterprise → Organização → Workspace → ambiente (`live`/`test`)**. Toda informação de negócio pertence a uma
organização, a um workspace e a um ambiente, e o isolamento acontece em duas camadas: filtro na aplicação **e** Postgres RLS com `FORCE`,
com a aplicação conectando com um papel que não é dono das tabelas. Esta spec cria esse alicerce e um recurso de exemplo (anotações do
workspace) que serve de molde para toda tabela de negócio futura.

O login de verdade chega na spec 003. Até lá, a identidade de quem usa vem de uma **identidade de desenvolvimento**: só existe fora de
produção, escolhe uma pessoa já cadastrada e passa pelo mesmo caminho que a sessão real vai usar. A spec 003 troca a fonte da identidade
sem mudar nada do isolamento.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Organizações não veem dados umas das outras (Priority: P1)

Duas empresas usam o WWA+. Uma pessoa da organização A cria anotações no workspace dela; uma pessoa da organização B faz o mesmo. Nenhuma
das duas consegue ver, listar, buscar, alterar ou apagar o que é da outra, nem pela tela, nem pela API, nem adivinhando identificadores.

**Why this priority**: é a promessa básica de um SaaS multi-tenant (art. V, não negociável). Sem isso nada mais pode ser construído.

**Independent Test**: com duas organizações semeadas, entrar como pessoa de A, criar uma anotação; entrar como pessoa de B e conferir que a
lista não a mostra e que pedir o identificador dela devolve "não encontrado"; repetir com uma consulta direta ao banco usando o papel da
aplicação sem filtro: o banco também não devolve.

**Acceptance Scenarios**:

1. **Given** as organizações A e B com anotações próprias, **When** uma pessoa de A lista as anotações, **Then** só aparecem as de A.
2. **Given** o identificador de uma anotação de B, **When** uma pessoa de A pede, altera ou apaga essa anotação, **Then** a resposta é
   "não encontrado", igual a um identificador inexistente, e nada muda em B.
3. **Given** o código da aplicação com um filtro esquecido, **When** a consulta roda com o contexto de A, **Then** o banco (RLS) ainda
   devolve só linhas de A.
4. **Given** uma conexão do papel da aplicação sem contexto de tenant, **When** consulta uma tabela de negócio, **Then** não vê nenhuma linha
   e não consegue inserir.

---

### User Story 2 - Ambientes live e test separados (Priority: P1)

Dentro de um workspace, a pessoa alterna entre **live** (dados reais) e **test** (sandbox). O que é criado em test não aparece em live e
vice-versa; o ambiente atual fica sempre visível na tela.

**Why this priority**: a API com sandbox (doc 06 §F5) e todo teste de agentes dependem dessa partição desde o início.

**Independent Test**: criar uma anotação em test, alternar para live e conferir que ela não aparece; voltar para test e ela está lá.

**Acceptance Scenarios**:

1. **Given** um workspace com anotações em live e em test, **When** a pessoa alterna para test, **Then** só vê as de test, e a tela
   indica claramente "Teste".
2. **Given** o ambiente test, **When** a pessoa cria uma anotação, **Then** ela é gravada com `environment = test` e não aparece em live.

---

### User Story 3 - Escolher organização e workspace (Priority: P2)

Quem tem acesso a mais de uma organização ou workspace escolhe onde trabalhar; quem tem só um não vê seletor nenhum (doc 06: "a UI só mostra
Enterprise e seletor de organização/workspace quando há mais de um").

**Why this priority**: necessário para a pessoa da Enterprise com várias empresas, mas uma PME com um workspace funciona sem isso.

**Independent Test**: entrar como uma pessoa com duas organizações e ver o seletor; entrar como uma pessoa com um único workspace e não ver.

**Acceptance Scenarios**:

1. **Given** uma pessoa membro das organizações A1 e A2 da mesma Enterprise, **When** abre o app, **Then** vê o seletor com as duas e só
   elas, com os workspaces de cada uma.
2. **Given** uma pessoa com um único workspace, **When** abre o app, **Then** não vê seletor e cai direto no workspace dela.
3. **Given** a pessoa pede um workspace de uma organização da qual não é membro, **Then** a API recusa como "não encontrado".

---

### User Story 4 - Toda alteração fica auditada (Priority: P2)

Quem administra a organização consulta quem criou, alterou ou apagou cada coisa, quando e por qual meio (pessoa ou agente), sem ver
registros de outras organizações.

**Why this priority**: art. V ("toda ação que altera dados é auditada"); precisa nascer junto com a primeira tabela de negócio.

**Independent Test**: criar, alterar e apagar uma anotação e conferir três registros de auditoria com autor, ação, alvo, momento,
organização, workspace e ambiente; conferir que a pessoa de B não vê os registros de A.

**Acceptance Scenarios**:

1. **Given** uma anotação criada, alterada e apagada, **When** se consulta a auditoria do workspace, **Then** aparecem três registros na
   ordem, cada um com quem, o quê, quando, alvo e meio (`person` ou `agent`).
2. **Given** a gravação da anotação falha, **Then** não fica registro de auditoria (mesma transação), e vice-versa.
3. **Given** um registro de auditoria, **When** alguém tenta alterá-lo ou apagá-lo pelo papel da aplicação, **Then** o banco recusa.

---

### User Story 5 - Ferramenta para quem constrói o produto (Priority: P3)

Quem desenvolve sobe o banco, aplica as migrações e semeia duas organizações de exemplo com um comando, e cada tabela de negócio nova tem
um molde e uma verificação automática que impede esquecer o RLS.

**Why this priority**: evita que a próxima tabela de negócio nasça sem isolamento; acelera as specs seguintes.

**Independent Test**: criar uma tabela de negócio nova sem política RLS e ver o teste de isolamento falhar apontando a tabela e a correção.

**Acceptance Scenarios**:

1. **Given** um banco vazio, **When** se roda `pnpm db:migrate` e `pnpm db:seed`, **Then** existem as tabelas, os papéis, as políticas e
   duas organizações de exemplo com pessoas, workspaces e anotações em live e test.
2. **Given** uma tabela com `organization_id` sem `FORCE ROW LEVEL SECURITY` ou sem política, **When** rodam os testes do banco, **Then** a
   verificação falha nomeando a tabela e dizendo como corrigir.

### Edge Cases

- Identificador de outro tenant e identificador inexistente devem ser indistinguíveis (mesmo código e mesma mensagem), para não vazar
  existência.
- Pedido sem contexto de tenant numa rota que exige: recusa com erro padronizado (`UNAUTHORIZED` sem identidade; `NOT_FOUND` para
  workspace que a pessoa não alcança).
- Conexão reaproveitada do pool não pode carregar o contexto de um pedido anterior: o contexto vale só para a transação do pedido.
- Workspace arquivado: some das listas e recusa escrita, mas a auditoria continua consultável.
- Identidade de desenvolvimento em produção: não existe; o servidor nem registra a rota.
- Banco fora do ar: o status do sistema continua respondendo (spec 001) e as rotas de tenant devolvem erro de indisponibilidade traduzível,
  sem detalhes técnicos.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O modelo de dados MUST ter Parceiro, Enterprise, Organização e Workspace em hierarquia estrita (cada nível pertence a
  exatamente um nível acima), com o ambiente (`live`, `test`) como partição dentro do workspace; a WWA é o parceiro padrão.
- **FR-002**: Toda tabela de negócio MUST ter `organization_id`, `workspace_id` e `environment`, com `enterprise_id` e `partner_id`
  desnormalizados, e o banco MUST garantir que esses valores batem com a hierarquia real (não dá para gravar um workspace de outra
  organização).
- **FR-003**: Toda tabela de negócio MUST ter RLS ligado com `FORCE`, com política que só deixa ler e escrever linhas da organização, do
  workspace e do ambiente do contexto atual; sem contexto, nenhuma linha.
- **FR-004**: A aplicação MUST conectar com um papel sem `BYPASSRLS` e que não é dono das tabelas; migrações rodam com outro papel.
- **FR-005**: O contexto de tenant (pessoa, organização, workspace, ambiente) MUST ser aplicado por transação (`set_config(..., true)`) e
  nunca vazar entre pedidos que compartilham conexão.
- **FR-006**: A aplicação MUST também filtrar por tenant em toda consulta (defesa em profundidade), e um identificador fora do contexto MUST
  dar a mesma resposta de um inexistente.
- **FR-007**: A pessoa MUST ver só as organizações das quais é membro e, nelas, os workspaces não arquivados; nesta spec todo membro de uma
  organização alcança todos os workspaces dela (acesso por workspace e por time chega na spec 004).
- **FR-008**: A API MUST expor: o contexto atual (pessoa, organizações e workspaces alcançáveis), a troca de organização, workspace e
  ambiente, e o CRUD do recurso de exemplo (anotações), todos pelo contrato oRPC de `packages/contracts`.
- **FR-009**: Toda alteração de dados MUST gravar um registro de auditoria na mesma transação, com autor, meio (`person` ou `agent`), ação,
  tipo e identificador do alvo, momento, organização, workspace e ambiente; o registro é só de inserção (sem update nem delete pelo papel da
  aplicação).
- **FR-010**: A auditoria MUST ser consultável por workspace e ambiente, respeitando o mesmo isolamento.
- **FR-011**: A interface web e o desktop MUST mostrar o ambiente atual sempre visível, permitir alternar entre live e test e mostrar o
  seletor de organização e workspace só quando houver mais de uma opção.
- **FR-012**: A identidade de desenvolvimento MUST existir só quando o ambiente do servidor não é `production`, escolher entre pessoas já
  cadastradas e entrar pelo mesmo ponto de resolução de identidade que a spec 003 vai usar.
- **FR-013**: MUST existir `pnpm db:migrate` (migrações versionadas, só para frente, aplicadas uma vez, registradas) e `pnpm db:seed`
  (duas organizações de exemplo em Enterprises diferentes e uma Enterprise com duas organizações).
- **FR-014**: MUST existir uma verificação automática que lista toda tabela com `organization_id` e falha se faltar RLS, `FORCE`, política ou
  os privilégios certos, dizendo como corrigir.
- **FR-015**: Todos os textos novos MUST estar nos catálogos pt-BR, en e es; nenhum erro técnico cru (SQL, nome de constraint) chega à tela.
- **FR-016**: O acesso ao banco MUST ficar atrás de portas no `packages/core` com a implementação Postgres em
  `packages/adapters/src/providers/database/postgres/` (art. IV).

### Key Entities

- **Partner**: revenda ou white-label; a WWA é o padrão. Nome, slug.
- **Enterprise**: grupo empresarial; pertence a um parceiro. Nome.
- **Organization**: empresa; pertence a uma Enterprise. Nome, slug, país, região de dados.
- **Workspace**: espaço de operação; pertence a uma organização. Nome, slug, arquivado em.
- **Environment**: `live` ou `test`; não é tabela, é partição em cada linha de negócio.
- **Person (user)**: quem usa; nesta spec só nome e e-mail (credenciais na 003).
- **OrganizationMember**: vínculo pessoa ↔ organização.
- **Note**: recurso de exemplo do workspace (título, corpo, autor); molde de tabela de negócio.
- **AuditEntry**: registro só de inserção de cada alteração.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos testes de isolamento (lista, leitura, alteração, remoção e consulta direta ao banco), uma organização não vê nem
  altera dados de outra, e o resultado de um identificador alheio é idêntico ao de um inexistente.
- **SC-002**: 100% das tabelas com `organization_id` passam na verificação de RLS; uma tabela nova sem RLS faz `pnpm validate` falhar.
- **SC-003**: Alternar entre live e test na tela troca os dados exibidos em menos de 1 segundo, e nenhum dado de um ambiente aparece no outro.
- **SC-004**: 100% das alterações do recurso de exemplo geram exatamente um registro de auditoria na mesma transação.
- **SC-005**: Uma pessoa que desenvolve vai de banco vazio a duas organizações semeadas com um comando de migração e um de semente.

## Assumptions

- Postgres 16 ou mais novo (compose da spec 001 usa 16; a ADR 008 prevê 17 em produção); nada desta spec depende de recurso exclusivo do 17.
- Login, sessões e convites são da spec 003; funções, roles e `authz.can()` da 003/004. Nesta spec, ser membro da organização basta para ler
  e escrever no workspace.
- Dedicado e self-host usam o mesmo modelo e ficam fora desta spec; região de dados é só um campo.
- Sem Docker nesta sessão de nuvem: os testes de banco rodam contra um Postgres real quando `DATABASE_URL` de teste está definido e são
  pulados com aviso caso contrário; o CI sobe um Postgres de serviço e roda todos.
