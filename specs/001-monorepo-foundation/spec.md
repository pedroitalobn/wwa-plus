# Feature Specification: Fundação do monorepo do WWA+

**Feature Branch**: `001-monorepo-foundation` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Spec 001 · Fundação do monorepo do WWA+. Base de engenharia sobre a qual as três frentes do MVP (Desktop, Web e agentes de negócio na nuvem) e a Fundação da plataforma serão construídas em paralelo, por times diferentes, sem divergir. Precisa entregar: um único repositório com espaços para apps (web, admin, desktop, mobile, cli, api, worker, connector) e pacotes compartilhados (core, contracts, adapters, runtime, authz, billing, context, db, ui, config, sdk); contratos compartilhados como fonte única da verdade entre todas as superfícies; regras automáticas de fronteira (código de fornecedor só em adapters/providers, renderer não importa host, contracts sem dependências de plataforma); i18n com pt-BR como idioma primário desde o primeiro dia; lint, formatação, checagem de tipos e testes rodando localmente e no CI em todo PR; um comando para subir o ambiente de desenvolvimento local completo (banco, mensageria) e um app de exemplo de cada tipo funcionando ponta a ponta (API respondendo, web e desktop exibindo dados vindos da API por contrato tipado); convenções documentadas para agentes de código (AGENTS.md/CLAUDE.md). Fora de escopo: tenancy, auth, billing e qualquer funcionalidade de produto (specs 002+)."

## Contexto

O MVP do WWA+ avança em três frentes paralelas (Desktop, Web e agentes de negócio na nuvem) sobre uma fundação comum
(ADR 025). Sem uma base de engenharia única, cada time tende a criar seus próprios modelos de dados, convenções e atalhos,
e as superfícies divergem. Esta spec define a base que impede isso: um só repositório, um só conjunto de contratos,
fronteiras verificadas automaticamente e um ambiente de desenvolvimento que qualquer pessoa (ou agente de código) sobe em minutos.

**Usuários desta feature:** desenvolvedores das três frentes, o núcleo de plataforma, revisores de PR e agentes de código
(Claude Code e similares) que trabalham no repositório.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ambiente local completo com um comando (Priority: P1)

Uma pessoa desenvolvedora recém-chegada clona o repositório, executa **um único comando** e passa a ter rodando na própria máquina
os serviços de apoio (banco de dados e mensageria) e os apps de exemplo: a API respondendo, o app web e o app desktop exibindo
dados que vieram da API.

**Why this priority**: sem isso, nenhuma frente consegue começar, e cada pessoa gasta dias montando o próprio ambiente. É o que
destrava o trabalho paralelo dos três times.

**Independent Test**: em uma máquina limpa com apenas os pré-requisitos documentados, clonar o repositório, executar o comando
de desenvolvimento e verificar que a API responde e que web e desktop mostram o mesmo dado de exemplo vindo dela.

**Acceptance Scenarios**:

1. **Given** uma máquina com os pré-requisitos documentados e o repositório recém-clonado, **When** a pessoa executa o comando
   de desenvolvimento, **Then** banco, mensageria, API, web e desktop sobem sem passos manuais adicionais.
2. **Given** o ambiente rodando, **When** a pessoa abre o app web e o app desktop, **Then** ambos exibem o mesmo dado de exemplo
   obtido da API (ex.: status e versão do sistema), em português.
3. **Given** o ambiente rodando, **When** a pessoa altera o código de um app, **Then** a mudança aparece sem reiniciar todo o ambiente.
4. **Given** um pré-requisito ausente (ex.: serviço de containers parado), **When** o comando é executado, **Then** ele falha com
   uma mensagem em português dizendo o que falta e como resolver.

---

### User Story 2 - Contratos como fonte única da verdade (Priority: P1)

Quando alguém define ou altera um contrato (formato de uma requisição, resposta ou evento), todas as superfícies que o usam
(API, web, desktop, CLI e, depois, mobile e SDK) passam a enxergar o novo formato a partir da mesma definição, e qualquer uso
incompatível é apontado **antes do merge**.

**Why this priority**: é o mecanismo que impede as três frentes de divergirem. Contratos duplicados ou escritos à mão em cada
superfície geram bugs silenciosos entre times.

**Independent Test**: alterar um campo de um contrato de exemplo e verificar que a checagem local e a do PR apontam todos os
pontos que deixaram de ser compatíveis, sem precisar rodar os apps.

**Acceptance Scenarios**:

1. **Given** o contrato de exemplo usado pela API, pela web e pelo desktop, **When** um campo obrigatório é renomeado só no contrato,
   **Then** a checagem aponta os consumidores incompatíveis antes do merge.
2. **Given** um dado recebido pela API que não respeita o contrato, **When** a requisição chega, **Then** ela é rejeitada com um erro
   padronizado e legível, sem chegar à lógica de negócio.
3. **Given** um novo contrato criado no pacote de contratos, **When** a pessoa o usa na web e no desktop, **Then** não precisa redeclarar
   o formato em nenhum dos dois.

---

### User Story 3 - Fronteiras de arquitetura verificadas automaticamente (Priority: P1)

As regras de arquitetura da constitution são verificadas por máquina em todo PR: código de fornecedores externos só pode existir
dentro da área de adaptadores; a interface do desktop não pode importar o código do host; o pacote de contratos não pode depender de
nenhuma plataforma específica; nenhum pacote compartilhado pode depender de um app.

**Why this priority**: com três times e agentes de código escrevendo em paralelo, regra que não é verificada automaticamente é violada.
Corrigir acoplamento depois custa uma reescrita.

**Independent Test**: abrir um PR de teste que viola cada regra (uma por vez) e verificar que a checagem falha apontando o arquivo,
a regra violada e como corrigir.

**Acceptance Scenarios**:

1. **Given** um arquivo fora da área de adaptadores que importa a biblioteca de um fornecedor externo, **When** as checagens rodam,
   **Then** elas falham indicando o arquivo e a regra "código de fornecedor só em adaptadores".
2. **Given** a interface do desktop importando um módulo do host, **When** as checagens rodam, **Then** elas falham.
3. **Given** o pacote de contratos importando algo específico de navegador, servidor ou desktop, **When** as checagens rodam, **Then** elas falham.
4. **Given** um pacote compartilhado importando um app, **When** as checagens rodam, **Then** elas falham.
5. **Given** um PR sem violações, **When** as checagens rodam, **Then** elas passam sem falsos positivos.

---

### User Story 4 - Qualidade verificada localmente e em todo PR (Priority: P2)

Formatação, lint, checagem de tipos, testes, checagem de fronteiras e checagem de textos traduzíveis rodam com um comando local e,
de forma idêntica, em todo PR. O PR só pode ser integrado com tudo verde, e só as partes afetadas pela mudança são reverificadas.

**Why this priority**: garante que o que passa na máquina de quem desenvolve passa no CI e vice-versa, e mantém o tempo de feedback
curto mesmo com o repositório crescendo.

**Independent Test**: abrir um PR com um erro de cada tipo (formatação, tipo, teste falhando) e verificar que cada um bloqueia a
integração; abrir um PR que muda só um pacote e verificar que apenas ele e seus dependentes são reverificados.

**Acceptance Scenarios**:

1. **Given** um PR com um teste falhando, **When** o CI roda, **Then** o PR fica bloqueado e o motivo aparece no próprio PR.
2. **Given** um PR que altera só um pacote, **When** o CI roda, **Then** apenas esse pacote e seus dependentes são verificados.
3. **Given** a pessoa rodando o comando local de verificação, **When** ele termina com sucesso, **Then** o CI passa com o mesmo código.

---

### User Story 5 - Multilíngue desde o primeiro dia: pt-BR, inglês e espanhol (Priority: P2)

Todo texto visível ao usuário em qualquer superfície vem de um catálogo de mensagens em **pt-BR, inglês e espanhol**, com pt-BR como
idioma de referência e fallback, e estrutura pronta para outros idiomas. Datas, números e moedas seguem o locale. Um texto visível escrito diretamente no código é apontado pelas checagens.

**Why this priority**: a constitution (art. X) exige o produto global desde o início (Brasil, EUA e Europa); retrofitar depois exige revisar todas as telas.

**Independent Test**: inserir um texto visível escrito direto no código de um app de exemplo e verificar que a checagem aponta;
trocar o idioma do app de exemplo entre pt-BR, inglês e espanhol e verificar que todos os textos e formatos mudam.

**Acceptance Scenarios**:

1. **Given** um app de exemplo, **When** ele é aberto em um sistema configurado em pt-BR, inglês ou espanhol, **Then** todos os textos aparecem
   nesse idioma vindos do catálogo, e datas e números seguem o locale.
2. **Given** um texto visível adicionado sem passar pelo catálogo, **When** as checagens rodam, **Then** elas apontam o arquivo e a linha.
3. **Given** uma chave presente no pt-BR e ausente em inglês ou espanhol, **When** as checagens rodam, **Then** elas apontam a chave faltante
   (e, em execução, o texto em pt-BR aparece como fallback).

---

### User Story 6 - Convenções para pessoas e agentes de código (Priority: P3)

Pessoas e agentes de código encontram, na raiz e em cada área do repositório, instruções curtas sobre onde cada coisa vive, quais
regras valem, como rodar e verificar o trabalho e o fluxo de specs (Spec Kit).

**Why this priority**: agentes de código serão parte do time; instruções claras reduzem retrabalho e violações. É P3 porque as
checagens automáticas (US3, US4) já seguram as regras críticas.

**Independent Test**: pedir a um agente de código que crie um novo pacote compartilhado seguindo apenas as instruções do repositório
e verificar que o resultado passa em todas as checagens sem correção manual.

**Acceptance Scenarios**:

1. **Given** o repositório, **When** um agente de código lê as instruções da raiz, **Then** encontra a estrutura, as regras da
   constitution, os comandos de desenvolvimento e verificação e o fluxo de specs.
2. **Given** uma área com regras próprias (ex.: adaptadores, desktop), **When** alguém trabalha nela, **Then** encontra um arquivo de
   instruções local com essas regras.

### Edge Cases

- Porta já ocupada por outro processo na máquina: o comando de desenvolvimento informa qual porta e como trocar, em vez de falhar sem explicação.
- Ambiente rodado pela segunda vez com dados antigos: sobe reaproveitando os dados, e existe um comando documentado para zerar o ambiente.
- Máquina sem suporte a app desktop gráfico (ex.: servidor remoto): API e web sobem normalmente; o desktop é pulado com aviso.
- Sistemas operacionais diferentes (macOS, Windows, Linux): o comando de desenvolvimento e as checagens funcionam nos três.
- Mudança em contrato usada por um app ainda vazio (placeholder): não gera falso positivo.
- Dependência externa com vulnerabilidade conhecida ou versão não fixada: as checagens do PR apontam.
- Segredo (chave, token) adicionado por engano a um commit: as checagens do PR bloqueiam.

## Fricção

- **Persona e fluxo**: pessoa desenvolvedora (ou agente de código) do clone até o ambiente rodando e o primeiro PR verde.
- **Passos até o primeiro valor**: 3 (instalar pré-requisitos documentados → clonar → executar o comando de desenvolvimento). Orçamento: ≤ 30 min.
- **Campos digitados**: 0 · **Decisões pedidas**: 0 (portas, credenciais e dados locais têm padrão).
- **Ações fora do produto**: instalar runtime e serviço de containers → minimizar com verificação automática dos pré-requisitos e instruções por SO.
- **Padrão zero-configuração**: variáveis de ambiente de desenvolvimento geradas na primeira execução; nenhum segredo real necessário.
- **Detectado automaticamente**: SO, pré-requisitos ausentes, portas ocupadas, ambiente sem interface gráfica (pula o desktop).
- **Mensagens de erro com solução**: FR-018.
- **Caminho de ouro em máquina limpa**: sim, no CI (SC-001 e SC-007), em macOS, Windows e Linux.

## Requirements *(mandatory)*

### Functional Requirements

**Estrutura**
- **FR-001**: O repositório MUST ser único e conter espaços dedicados para os apps `web`, `admin`, `desktop`, `mobile`, `cli`, `api`,
  `worker` e `connector`, e para os pacotes compartilhados `core`, `contracts`, `adapters`, `runtime`, `authz`, `billing`, `context`,
  `db`, `ui`, `config` e `sdk`.
- **FR-002**: Cada app e pacote MUST ter um propósito declarado em uma linha e um responsável (frente ou núcleo de plataforma) documentados.
- **FR-003**: Apps e pacotes sem implementação nesta spec MUST existir como esqueletos que passam em todas as checagens.

**Contratos**
- **FR-004**: Formatos de requisições, respostas, eventos e erros trocados entre superfícies MUST ser definidos uma única vez no pacote de contratos.
- **FR-005**: Toda entrada recebida pela API MUST ser validada contra o contrato antes de chegar à lógica de negócio; entradas inválidas MUST
  receber um erro padronizado.
- **FR-006**: Web, desktop e CLI MUST consumir a API exclusivamente por um cliente derivado dos contratos, sem redeclarar formatos.
- **FR-007**: Uma alteração incompatível em um contrato MUST ser detectada antes do merge em todos os consumidores afetados.

**Fronteiras**
- **FR-008**: As checagens MUST bloquear código de fornecedor externo fora da área `adapters/providers/<família>/<id>/`, e um provedor que
  importa outro provedor.
- **FR-009**: As checagens MUST bloquear a interface do desktop importando o host, e o pacote de contratos dependendo de qualquer plataforma.
- **FR-010**: As checagens MUST bloquear pacotes compartilhados importando apps.
- **FR-011**: Cada violação MUST ser reportada com arquivo, regra violada e orientação de correção.

**Qualidade e CI**
- **FR-012**: MUST existir um único comando local que executa formatação, lint, checagem de tipos, testes, fronteiras e textos traduzíveis.
- **FR-013**: As mesmas verificações MUST rodar em todo PR, e o PR MUST ficar bloqueado se alguma falhar.
- **FR-014**: O CI MUST reverificar apenas o que foi afetado pela mudança e seus dependentes, reaproveitando resultados anteriores.
- **FR-015**: As checagens do PR MUST bloquear segredos em commits e apontar dependências com vulnerabilidades conhecidas ou versões não fixadas.

**Ambiente de desenvolvimento**
- **FR-016**: MUST existir um único comando que sobe banco de dados, mensageria e os apps de exemplo (API, web, desktop) com recarga automática.
- **FR-017**: MUST existir comandos documentados para parar o ambiente e para zerá-lo (apagar dados locais).
- **FR-018**: Pré-requisitos ausentes ou portas ocupadas MUST gerar mensagens no idioma do sistema (pt-BR, inglês ou espanhol) com a causa e a solução.

**Apps de exemplo (ponta a ponta)**
- **FR-019**: A API de exemplo MUST expor um endpoint de status (nome, versão, ambiente e saúde do banco e da mensageria) definido por contrato.
- **FR-020**: Os apps web e desktop de exemplo MUST exibir o status vindo da API, usando o cliente derivado dos contratos e o design system compartilhado (tokens WWA nos modos Roxo e Papel, doc 30).
- **FR-021**: A CLI de exemplo MUST exibir o mesmo status no terminal, com saída legível e opção de saída estruturada para scripts.
- **FR-022**: O app desktop de exemplo MUST separar interface, ponte e host conforme a constitution, mesmo sem funcionalidade de produto.

**Internacionalização**
- **FR-023**: Todo texto visível MUST vir de catálogos de mensagens em pt-BR, inglês e espanhol, com pt-BR como referência e fallback;
  datas, números e moedas MUST ser formatados pelo locale.
- **FR-024**: As checagens MUST apontar textos visíveis escritos fora do catálogo e chaves ausentes em qualquer um dos três idiomas.

**Convenções**
- **FR-025**: A raiz MUST conter instruções para pessoas e agentes de código: estrutura, regras da constitution, comandos e fluxo de specs.
- **FR-026**: Áreas com regras próprias (adaptadores, desktop, contratos) MUST conter instruções locais, carregadas automaticamente quando o
  trabalho toca aqueles caminhos (regras por área).
- **FR-027**: O repositório MUST ter instruções globais enxutas (até 500 linhas), uma pasta de **exemplos canônicos** (um por padrão do
  projeto) e uma área de **documentação de referência** consultada sob demanda.
- **FR-028**: MUST existir um comando único de validação que executa todos os portões (formatação, lint, tipos, testes, fronteiras, i18n) e
  comandos para carregar o contexto de cada subsistema.
- **FR-029**: Cada spec MUST ter um registro de progresso atualizado ao fim de cada sessão de trabalho (o que foi feito, o que falta, decisões).
- **FR-030**: Toda regra importante do repositório MUST existir duas vezes: como orientação no `AGENTS.md` ou nas regras por caminho e como verificação automática (lint, teste de fronteira ou passo de CI); `CLAUDE.md` MUST ser um link para o `AGENTS.md`.
- **FR-031**: Todo achado dos verificadores MUST trazer uma dica de correção concreta, e um verificador de deriva MUST apontar links quebrados, documentação desatualizada em relação ao código e arquivos de contexto acima do limite.

### Key Entities

- **App**: uma superfície executável (web, admin, desktop, mobile, CLI, API, worker, connector), com propósito, responsável e dependências permitidas.
- **Pacote compartilhado**: código reutilizado por vários apps, com fronteiras de dependência declaradas.
- **Contrato**: definição única do formato de uma requisição, resposta, evento ou erro, consumida por todas as superfícies.
- **Regra de fronteira**: uma restrição de dependência verificável (origem, destino proibido, mensagem de correção).
- **Catálogo de mensagens**: conjunto de textos visíveis por idioma (pt-BR, en, es), com pt-BR como base.
- **Verificação**: um passo de qualidade (formatação, lint, tipos, testes, fronteiras, i18n, segredos, dependências) executado localmente e no PR.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Uma pessoa nova vai do clone até API, web e desktop de exemplo funcionando em **menos de 30 minutos**, executando **um único comando**
  após instalar os pré-requisitos documentados.
- **SC-002**: **100%** das violações das regras de fronteira listadas (FR-008 a FR-010) são bloqueadas antes do merge, com **zero falsos positivos**
  no código de exemplo.
- **SC-003**: **100%** das alterações incompatíveis no contrato de exemplo são apontadas antes do merge em todos os consumidores.
- **SC-004**: O feedback do PR (todas as verificações) chega em **menos de 10 minutos** para mudanças que afetam um único pacote.
- **SC-005**: **Zero** textos visíveis fora do catálogo nos apps de exemplo; alternar entre pt-BR, inglês e espanhol muda **100%** dos textos visíveis.
- **SC-006**: Um agente de código cria um novo pacote compartilhado seguindo só as instruções do repositório e o resultado passa em todas as
  verificações **na primeira tentativa**.
- **SC-007**: O comando local de verificação e o CI produzem **o mesmo resultado** para o mesmo código em macOS, Windows e Linux.

## Assumptions

- As decisões técnicas já tomadas valem e serão detalhadas no plano: TypeScript em tudo (ADR 001), monorepo pnpm + Turborepo (ADR 002),
  adaptadores com fronteira rígida (ADR 011), Postgres + NATS (ADR 017), Electron no desktop (ADR 004), React no web/desktop.
- "Apps de exemplo ponta a ponta" nesta spec significa **API, web, desktop e CLI**; `admin`, `mobile`, `worker` e `connector` entram como
  esqueletos que passam nas checagens (FR-003) e ganham funcionalidade nas specs das frentes.
- O dado de exemplo é o **status do sistema**, escolhido por não exigir tenancy, auth nem regras de produto (fora de escopo).
- O CI roda no GitHub (repositório `pedroitalobn/wwa-plus`); o provedor de CI pode mudar sem alterar os requisitos.
- Os pré-requisitos locais (runtime de JavaScript, gerenciador de pacotes, serviço de containers) são documentados e instalados pela pessoa.
- Os apps de exemplo têm textos completos em pt-BR, inglês e espanhol (premissa global, constitution art. X); traduções revisadas por nativos ficam para antes do lançamento.
- Fora de escopo: tenancy, auth, billing, model gateway, runtime de agentes e qualquer funcionalidade de produto (specs 002 em diante),
  publicação nas lojas e pipeline de release.
