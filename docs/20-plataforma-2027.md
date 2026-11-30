# 20 · A plataforma de agentes de 2027: atores, filesystem, conversas, listeners, workflows e apps

> Referência: John Suh, "Agent platform of 2027" (post no X, nov/2026). O texto descreve a plataforma de agentes como **um sistema
> operacional dentro do sistema operacional**, cujo valor está em ser **customizável e extensível** pelo próprio cliente, com agentes
> modificando aplicações sob comando. Este documento mapeia cada tese para o WWA+ e registra o que muda no plano.

## Resumo das teses e da posição do WWA+

| Tese | Já estava no plano | O que muda |
|---|---|---|
| **Agentes como atores** | Execuções duráveis no Postgres, orquestrador com eventos | Modelo de programação passa a ser **ator por instância de agente** |
| **Definição × instância × sessão** | Agents as code, versões | Separação explícita das três coisas |
| **Ambientes e computadores N × M** | WWA+ Cloud, desktop, host | **Clones de sandboxes com checkpoint**, enxames, configuração pelo agente |
| **Filesystem compartilhado com RBAC** | Workspace por agente, Context Fabric | **Filesystem da organização** com permissões próprias, versionado |
| **Conversa separada da sessão** | AppThread × ProviderThread, "conversa completa" a um toque | A conversa vira objeto de primeira classe; o agente **publica** nela por ferramenta |
| **Inbox de aprovações e perguntas** | Caixa única de aprovações | **Apps de revisão por cliente** dentro do inbox |
| **Listeners e monitores** | Check-ins, vigiar eventos, webhooks da Uniq, CDC do Connector | **Listeners criados sob demanda** pelo agente, com filtros determinísticos ou por modelo |
| **Workflows como código** | Runs, Flow Builder visual | **Código primeiro**; o visual vira visualização e ajuste, não a forma principal de criar |
| **Tudo é app** | Artefatos, transcript visual | **Apps padrão forkáveis por cliente**, modificados por agentes sob comando |

## 1. Agentes como atores

- **Tese:** em vez de rodar agentes como workflows (estilo Temporal), cada agente vira um **ator** com runtime independente e isolado.
  Isso permite que implementações diferentes do loop de agente convivam no mesmo backend, inclusive no mesmo tenant, e que um harness que
  se aprimora **escreva as próprias extensões e hooks** sem colocar os outros em risco.
- **No WWA+:**
  - Cada **instância de agente é um ator**: caixa de entrada própria (a mailbox do doc 09), estado próprio, um turno por vez, acordado por
    mensagens, eventos, timers ou listeners.
  - O ator roda num **runtime isolado** do tipo do harness (WWA+ Harness, Claude Code, Codex, ACP, Hermes); extensões e hooks escritos pelo
    próprio agente rodam dentro desse isolamento e passam pelo Learning Engine antes de valer para outros (doc 10).
  - O armazenamento continua o mesmo (Postgres + eventos + outbox, ADRs 017 e 028): o ator é o **modelo de programação**, não um banco novo.
  - **Spike na spec do runtime**: implementar a camada de atores sobre o que já temos ou adotar uma biblioteca de atores em TypeScript
    (referências citadas: Cloudflare Durable Objects, Rivet, Pi-Durable).

### Definição × instância × sessão

| Conceito | O que é | Exemplo |
|---|---|---|
| **Definição de agente** | Código/configuração versionada: instruções, ferramentas, papel, harness, políticas | "Agente de Cobrança v7" |
| **Instância** (ator) | Uma execução viva de uma definição, com estado e caixa de entrada; é ela que vira **membro** da empresa, com departamento, time, função e responsável (doc [34](34-agentes-como-membros.md)) | "Cobrança da filial Sul" |
| **Sessão** | Um trabalho concreto dessa instância, com seu histórico e seu ambiente | "Negociação com a Loja X, 29/11" |

Isso permite tanto o **mega-agente** (uma definição com tudo) quanto **agentes enxutos sob medida** (só as ferramentas necessárias). O texto
observa que, na prática, até quem defende o mega-agente prefere agentes definidos em código com poucas ferramentas por tarefa; o WWA+
suporta os dois.

## 2. Ambientes e computadores (N agentes × M computadores)

- Dois tipos: **sandboxes na nuvem** (WWA+ Cloud, vários provedores) e **computadores das pessoas** (desktop, servidor, via relay).
- **Checkpoint e clone**: tirar um snapshot de um ambiente e clonar quantas vezes precisar.
- Combinações livres: um agente sobe cinco sandboxes para testar configurações diferentes; uma VM por agente; mil agentes em cem VMs.
- **Configuráveis pelo agente**, dentro de orçamento e política ("preciso de três ambientes com o ERP de teste para comparar propostas").
- Complementa o doc 12.

## 3. Filesystem compartilhado com RBAC

Um **filesystem POSIX da organização na nuvem**, montável em qualquer ambiente (WWA+ Cloud, servidor, desktop), com **controle de acesso
separado do computador**:

| Parte | Contém |
|---|---|
| "Parte GitHub" | Definições de agentes, skills, extensões, workflows, constituições e **apps**, com versão (`git` ou `jj` por diretório) |
| "Parte Drive" | Arquivos enviados, baixados e gerados, entregáveis, artefatos |

- **Permissões** em três modelos configuráveis pela organização: o agente tem identidade própria (como um funcionário), o agente herda as
  permissões **de quem iniciou o turno**, ou a combinação dos dois (interseção, como já previsto em F2).
- **Segredos nunca ficam em arquivos**: continuam no cofre e no proxy de saída (ADR 051), mesmo que o texto cite `.env`.
- Vira o **substrato do compartilhamento em equipe** (doc 19) e do Context Fabric (doc 17): compartilhar uma skill ou um agente é dar acesso a um diretório.
- Referências citadas: Archil, filesystems sobre S3, JuiceFS.

## 4. Conversa separada da sessão

- O que a pessoa vê é uma **conversa**, no mesmo nível de um canal do Slack, um chat do WhatsApp ou uma thread de e-mail; não a sessão crua do agente.
- O agente **publica na conversa por uma ferramenta** (`post_message`, `post_artifact`, `ask`), em vez de a interface mostrar as mensagens
  internas do modelo.
- A sessão (ferramentas, raciocínio, passos) fica acessível como **inspeção e depuração**, como ler o código-fonte.
- Vários agentes e sessões podem publicar na mesma conversa; a mesma conversa pode estar num canal externo (WhatsApp via Uniq, Slack, e-mail).
- No WWA+: a `AppThread` do doc 09 passa a se chamar **Conversa** e é independente das sessões (`ProviderThread`).
- O texto prevê que ambientes que só embrulham sessões de agentes de código (cita o T3) vão sofrer com essa transição; por isso o WWA+ usa
  o t3code como **base técnica** de orquestração, não como modelo de interface.

## 5. Inbox

- A pessoa interage cada vez menos lendo conversas e cada vez mais por um **inbox focado em aprovações e perguntas** (já previsto).
- Novo: o inbox suporta **apps de revisão específicos do cliente** para trabalho intermediário que precisa de ação humana (ex.: tela de
  revisão de proposta com margem, tela de conferência de nota fiscal), criados e ajustados por agentes (seção 8).

## 6. Listeners e monitores

- Agentes definem **fluxos de eventos do mundo externo por cliente**: webhooks, WebSocket, Kafka, CDC de banco, caixas de e-mail, filas,
  canais da Uniq, eventos do Connector.
- Cada listener traduz eventos em **sinais** de forma **determinística** (código, regra) ou **agêntica** (um modelo pequeno filtra e classifica).
- **Criados sob demanda pelo próprio agente**, sem depender de integração pronta da plataforma:
  > "Todo e-mail que chegar, filtre e dispare o agente" → "Na verdade, em lotes, de todas as minhas contas" → "E-mails de @acme.com.br na
  > próxima semana são urgentes".
- Têm escopo, prazo de validade, orçamento e política; aparecem para o usuário e para o admin.
- **Superconjunto** de cron, check-ins e vigiar eventos (doc 19): tudo vira listener.
- Fontes no MVP incluem **menções e mensagens no Slack e no Teams** e **eventos do GitHub**, além de webhooks compatíveis com o padrão
  **Standard Webhooks** (assinatura e reenvio).
- Cada listener guarda um **marcador do último item processado**, um **ledger** do que fez e um **teto de gasto**; filtros podem usar
  **modelos de decisão** (ex.: Jev) com perguntas tipadas, muito mais baratos que um LLM (doc 22).

## 7. Workflows como código

- Workflows de negócio são longos e misturam passos **agênticos e determinísticos**; devem ser **duráveis e por cliente**.
- Automação de arrastar e soltar (estilo n8n, Zapier original) é inferior a **código**, e como a plataforma já centraliza os fluxos de dados
  (APIs, MCP), é ela quem deve hospedar os workflows.
- **Mudança no plano:** o Flow Builder deixa de ser um editor de arrastar e soltar como forma principal de criação. Workflows são
  **código TypeScript gerado e editado por agentes** a partir de linguagem natural ("quando um boleto vencer há 3 dias, …"), versionados no
  filesystem da organização e executados pelo orquestrador (Runs, doc 09). O visual continua como **visualização, inspeção e ajustes simples**.
- Referências citadas: Zapier Zaps, Rivet Workflows.

## 8. Tudo é app (apps da empresa)

- Artefatos, apps do ChatGPT, widgets, protótipos: **tudo converge no conceito de app**, e a representação (JSON de UI generativa, DSL
  híbrida com HTML, framework próprio) importa menos que a plataforma suportar todas.
- **Todas as telas do produto são apps no filesystem** que o cliente pode customizar. Ex.: a tela de conversas, o inbox, os painéis.
  Cada organização (ou usuário) recebe um **clone** do app padrão e pode estendê-lo, como um sistema operacional vem com aplicativos padrão.
- **Agentes modificam os apps sob comando**: em vez de depender de uma equipe de implantação do fornecedor, a pessoa pede "mostre a margem
  na tela de aprovação de descontos" e o agente altera o app da empresa.
- É a crítica ao SaaS vertical: empresas do mesmo setor compartilham o "substantivo" (revisar uma nota fiscal) mas o processo de cada uma é
  próprio; o WWA+ entrega o app padrão do Pack e cada empresa o adapta com agentes.

### Contêineres de apps
| Contêiner | Uso |
|---|---|
| Interface tipo terminal com painéis | Só no **modo desenvolvedor** (operação técnica, desktop); nunca o padrão (doc [36](36-criacao-fluida.md)) |
| App dentro da mensagem | Cards de aprovação, formulários, gráficos no chat |
| App no centro com o chat na lateral | Planilha, CRM, painel com o agente ao lado |
| Canvas infinito | Fluxos, mapas, quadros (doc 19) |
| Janelas sobrepostas em tela fixa | Experiência de "sistema operacional" no desktop |
| Painéis redimensionáveis | Dashboards (estilo Metabase) |

### Salvaguardas dos apps
- Apps rodam isolados (sandbox no navegador e no desktop) e acessam dados **só pelas APIs da plataforma**, com as permissões de quem usa.
- Versões e rollback no filesystem; mudanças feitas por agentes passam por revisão quando o app é compartilhado com o time.
- Atualizações do app padrão são **mescladas** com o fork da empresa, com ajuda de um agente.
- Apps fazem parte dos **Packs** e do acervo do time (doc 19).
- Artefatos e mini apps produzidos pelos agentes (três níveis, runtime isolado com capacidades declaradas, publicação externa com aprovação) estão no doc [31](31-artefatos-e-mini-apps.md); um mini app adotado pelo time é promovido a app da empresa.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Definição × instância × sessão; conversa separada da sessão (agente publica por ferramenta); listeners básicos (webhook, e-mail, eventos da Uniq, cron) criados pelo agente; inbox com cards e apps dentro da mensagem; filesystem da organização com RBAC para skills, agentes e arquivos |
| **v0.2** | Camada de atores (após spike); workflows como código gerados por agentes com visualização; apps padrão forkáveis (inbox, conversas, painéis) e apps de revisão por cliente; snapshot e clone de ambientes; versão (`git`/`jj`) no filesystem |
| **v1** | Enxames N × M; listeners de Kafka/WebSocket/CDC sob demanda; todos os contêineres de apps; mescla assistida de atualizações dos apps padrão |
