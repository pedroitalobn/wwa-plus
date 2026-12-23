# 24 · Cérebro da Empresa como wiki viva (e um segundo cérebro para cada pessoa)

> Referência: **Second Brain OS** ([undefined-ui/second-brain-os](https://github.com/undefined-ui/second-brain-os), MIT): curso de
> agentes, cinco handbooks (grafos de conhecimento, gates, harnesses, loops, evals) e um projeto prático de **segundo cérebro**, uma base
> de conhecimento que um agente constrói e mantém em markdown simples (padrão "LLM wiki"), com 18 skills, 72 comandos e 6 sub-agentes.

> **Situação:** a primeira fase está no ar em `/brain` (documentos, páginas com recibo, busca sem modelo, retirada e saúde); ver a
> [spec 097](../specs/097-cerebro/spec.md). Curador noturno, segundo cérebro pessoal e exportação ainda não.

## A ideia

O conhecimento de uma empresa não deveria ficar só em vetores opacos. O WWA+ mantém o **Cérebro da Empresa** (doc 07) também como uma
**wiki viva em markdown**, escrita e mantida por agentes, legível por pessoas, versionada no filesystem da organização (doc 20):

| Camada | Conteúdo | No WWA+ |
|---|---|---|
| `raw/` (fontes) | O que entra: documentos, e-mails, transcrições de reuniões e vídeos, páginas web, exportações de chat, dados do ERP e da Uniq | Ingestão automática e manual |
| `wiki/` (conhecimento) | **Uma página por entidade** (cliente, produto, fornecedor, processo, política, pessoa-chave), ligadas entre si, com **recibos** (a fonte de cada fato) | Mantida pelos agentes; revisada por pessoas |
| `projects/` (trabalho) | O que está em andamento: projetos, negociações, campanhas | Ligado aos Runs e sessões (doc 09) |

> **Motor de recuperação** ([25](25-grafos-faceis-e-ludicos.md#o-motor-por-baixo-do-mapa-o-que-realmente-deixa-rápido)): cada escopo tem
> `ROUTER.md` (< 500 tokens), `index.md` (uma linha por nó), `nodes/` (uma ideia por arquivo), ligações só para dependências reais e
> `state.md`; a recuperação é lógica (índice → melhor nó → seção → uma ligação) antes de qualquer chamada ao modelo.

## Por que wiki e não só RAG vetorial

- **Uma página por entidade**, ligada a todos os documentos que a mencionam, dá **mais evidência com menos tokens** (pesquisa "Follow the
  Entities").
- **Busca por texto (grep/BM25) + links** resolve a maior parte das perguntas sem índice vetorial (pesquisa "Context as Infrastructure":
  85% num benchmark de navegação); vetores entram como complemento, não como base (pgvector continua disponível).
- **Recibos**: cada fato e cada ligação guarda a evidência; quando uma fonte é retirada (ou um titular pede exclusão pela LGPD/GDPR), o
  WWA+ remove o que dependia dela **sem precisar de chamadas a modelos** (pesquisa "Keep Your Receipts").
- **Markdown por baixo, interface simples por cima**: ninguém precisa de ferramenta externa (como o Obsidian, que é confuso para o público
  do WWA+). A pessoa usa só a interface do WWA+ (Mapa Vivo, páginas, busca, revisão em cartas). O markdown é o formato interno do motor e
  garante **exportação completa** (um .zip de arquivos simples) quando a empresa quiser levar seus dados: sem lock-in, sem complexidade.

> O grafo da wiki é visto e editado de forma visual e lúdica no **Mapa Vivo** ([25](25-grafos-faceis-e-ludicos.md)).

## Ingestão

| Fonte | Como entra |
|---|---|
| Páginas web | Clipper (extensão e botão no celular), listener de sites |
| YouTube, podcasts e reuniões | Transcrição e arquivamento automáticos |
| PDFs, contratos, livros, planilhas | Extração com OCR quando preciso |
| Exportações de chat | Com marcação de dados sensíveis (a fonte mais rica e mais delicada) |
| E-mail, agenda, chat do time | Conectores ao vivo (doc 13) |
| Sistemas | Context Packs (ERP, Uniq) viram páginas de entidades atualizadas |

## Manutenção pelos agentes

- Agentes **compilam** `raw/` em páginas de `wiki/`, atualizam ligações, resolvem duplicatas e marcam conflitos.
- Comandos de saúde: **/health** (páginas órfãs, fatos sem recibo, contradições, páginas desatualizadas), **/metrics** (crescimento, uso,
  perguntas sem resposta) e **/graph** (mapa de entidades).
- Escopo por projeto: o agente trabalha numa fatia do cérebro para manter qualidade conforme ele cresce.
- **Diagnóstico de memória** em três falhas (pesquisa EvalMem): **não guardado**, **não encontrado**, **não usado**; cada pergunta mal
  respondida é classificada e vira correção (doc 10).

## Segundo cérebro de cada pessoa

- Cada pessoa tem o **seu** segundo cérebro (anotações, leituras, ideias, compromissos), privado por padrão, com o mesmo formato.
- Ela pode **promover** páginas para o cérebro do time ou da empresa (com revisão), e o agente dela consulta o cérebro da empresa dentro
  das permissões dela.
- É um bom produto de entrada: valor individual no primeiro dia, que vira valor coletivo com o tempo.

## Outras lições do Second Brain OS que entram no plano

| Lição | Onde entra |
|---|---|
| Compactação que **só corta ou descarta**, nunca resume um resumo (até 50% mais barata) | Context Manager (doc 10) |
| O modelo relata mal o próprio progresso: **o runtime decide quando parar** | Supervisor e orçamentos (doc 10) |
| Automações agendadas com **marcador do último item processado, ledger e teto de gasto** | Listeners e rotinas (doc 20) |
| Manter uma mudança só se **treino e conjunto separado** melhorarem; juiz fixo não certifica upgrade | Verificação do Learning Engine (doc 10) |
| **Modelos de decisão** com respostas tipadas (ex.: Jev) como gates baratos | Doc 22 |
| Revisão com **buscadores em paralelo, verificador por votação e limite de rodadas** | Papel Revisor (docs 09 e 17) |
| `SKILL.md` agora é padrão neutro (Agentic AI Foundation) | Context Fabric e Galeria (docs 17 e 23) |
| Custo de contexto de cada skill e skills que nunca disparam | Diagnóstico de skills na Galeria e no Context Fabric |
| Ajustar o **harness por tarefa**, guardando lições (Harness² do Google) | Níveis 1 e 2 do aprendizado (doc 10) |

## Fábrica de conhecimento: o trabalho revela o que falta

Ideia do artigo "How to build a knowledge factory" (LangChain, nov/2026). Contexto é o que o agente tem na mão durante uma tarefa;
**conhecimento** é o entendimento reutilizável que mantemos para ele fazer a tarefa direito: o que uma métrica quer dizer, em que fonte
confiar, como a empresa trata um caso. Os melhores funcionários têm isso na cabeça, espalhado e muitas vezes nunca escrito. O objetivo não
é documentar tudo antes de os agentes começarem: é ter um sistema em que **fazer o trabalho revela o que falta** e fechar a lacuna melhora
o próximo trabalho.

### Três tipos de conhecimento

| Tipo | O que é | Onde mora no WWA+ |
|---|---|---|
| **Como fazer o trabalho** | Procedimentos, instruções e scripts do jeito da empresa | Skills (`SKILL.md`, docs [17](17-contexto-compartilhado-entre-provedores.md) e [23](23-galeria-skills-e-agentes.md)) |
| **Como o negócio funciona** | Definições, políticas e fatos sobre produtos, clientes, concorrentes e a organização; muda devagar | Wiki do Cérebro, modelo semântico e constituição ([07](07-contexto-empresarial.md), [18](18-harness-personalizavel.md)) |
| **Onde buscar o dado atual** | Que dado mora onde, qual fonte vale e como consultar | **Guias de acesso a dados**: skills de consulta sobre o Modelo Canônico e o WWA Connector ([07](07-contexto-empresarial.md)) |

Dado que muda rápido (status de pedido, saldo, receita do dia) **não é copiado** para o Cérebro: ele é lido ao vivo da fonte. O Cérebro
guarda o "onde e como", não a cópia.

### As peças da fábrica

1. **Os agentes sinalizam, não editam.** Toda tarefa tem a tool `sinalizar_conhecimento` (também no MCP, doc [29](29-servidor-mcp.md)):
   o que faltou ou estava errado, a evidência e, se possível, a correção sugerida. Pessoas sinalizam pelo mesmo caminho (corrigir uma
   resposta, "isso está desatualizado"). Os agentes que usam o conhecimento são ótimos para achar o problema, mas, se cada um editasse
   para resolver a própria tarefa, o acervo viraria contradição.
2. **O Curador mantém.** Um agente em segundo plano (o papel Bibliotecário do doc 17, rodando como rotina noturna e sob demanda) lê os
   sinais, as **fontes brutas** (Drive, Notion, e-mail, chats internos, esquemas do ERP) e os **rastros** das tarefas, inclusive as correções
   que uma pessoa fez com o agente ao vivo, e transforma isso em skills, páginas e guias atualizados.
3. **O formato importa menos.** Markdown e `SKILL.md` por baixo, exportação completa; o Curador sabe ler e escrever os formatos que a
   empresa já usa.

### Quem aprova o quê

| Mudança | Caminho |
|---|---|
| Fato da wiki com fonte clara | O Curador aplica com recibo; a página mostra "atualizado pelo Curador" e a pessoa dona da área é avisada |
| Guia de acesso a dados (ex.: coluna renomeada) | Aplica depois de uma consulta de teste passar na fonte |
| Skill (procedimento) | Passa pela verificação do Learning Engine (replay, canary), doc [10](10-harness-wwa.md) |
| Constituição e políticas | Só uma pessoa com permissão; o Curador propõe |

O Curador é o braço do Learning Engine para o conhecimento: mesma régua de verificação, mesmo ledger ("o que a empresa aprendeu esta semana").

### Exemplo de ponta a ponta

O agente de Finanças monta o relatório de receita. O dado bruto vem ao vivo do ERP e do CRM; o "como calculamos a receita recorrente" vem
da wiki; o "como montar o relatório do nosso jeito" vem de uma skill; o "onde está cada número" vem do guia de acesso. No meio da tarefa
ele percebe que uma coluna do ERP foi renomeada, acha a certa na hora e **sinaliza** com a sugestão. Depois a gerente financeira ajusta
com ele o cabeçalho que agora vale para todos os documentos. À noite, o Curador vê o sinal e o rastro da conversa e atualiza o guia de
acesso (nova coluna) e a skill de relatórios (novo cabeçalho). No dia seguinte, ninguém precisa corrigir de novo.

### Como cada site funciona

Quando um agente aprende a usar um site ou sistema web (onde fica cada coisa, que passos funcionam), isso vira **conhecimento amarrado ao
domínio** e é reaproveitado na próxima vez que qualquer agente com permissão abrir aquele site, pelo mesmo caminho do Curador.

### Como começar e como medir

- No onboarding, cada área começa por **um fluxo recorrente** (fechar o caixa, responder dúvidas de prazo): observar onde o agente trava e
  fechar esse ciclo primeiro.
- Métricas no painel: sinais abertos e resolvidos, tempo até resolver, sinais repetidos (o mesmo buraco duas vezes) e a queda das
  correções humanas por tipo de tarefa.

## Memória escolhida pelo tipo de agente

O Cérebro (wiki) é a fonte canônica do que a empresa sabe. Além dele, cada agente tem uma **memória de trabalho** cujo formato depende
do que ele faz (ideia do HarnessRouter, doc 05). O WWA+ escolhe o tipo na criação e **mostra o motivo**:

| O agente | Memória | Guardada |
|---|---|---|
| Atende pessoas e deve conhecê-las (Atendimento, Vendas, Assistente pessoal) | Fatos curtos extraídos das conversas | Por pessoa ou contato |
| Acompanha coisas que mudam e se relacionam (Inteligência, contas, projetos, monitoramento) | Grafo temporal de entidades e relações (alimenta o Mapa Vivo, doc 25) | Compartilhada pelo agente |
| Deve melhorar no próprio trabalho (operações, Tarefas em massa, automação) | Lições consolidadas em segundo plano (casa com o ledger do Learning Engine, doc 10) | Compartilhada pelo agente |
| Escreve notas que pessoas leem e editam (manuais, base de conhecimento) | Páginas markdown com links (o próprio Cérebro) | Compartilhada pelo agente |
| Trabalha só com o que recebe (tradução, formatação, revisão) | Nenhuma | — |

No MVP todos os tipos rodam sobre Postgres + pgvector e a wiki, atrás da interface de memória (MCP de memória, doc 17). Motores externos
(Mem0, Graphiti, Hindsight, ReMe, todos open source) entram depois como **adaptadores opcionais**, sem copiar código. Se o motor ideal
não está ligado, o próximo assume e o motivo diz isso; trocar de motor guarda a memória antiga desanexada; toda memória respeita o RBAC
do filesystem da organização (doc 20) e o "esquecer" do titular.

## Academia WWA+ (opcional)

O formato do Second Brain OS (curso em módulos, handbooks por camada, projetos práticos, recursos verificados) inspira uma **Academia
WWA+** em pt-BR, inglês e espanhol para clientes e parceiros: do primeiro agente ao harness personalizado, com projetos feitos dentro do
próprio produto.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Wiki viva da empresa (raw/wiki/projects) com uma página por entidade e recibos; ingestão de documentos, web e reuniões; busca texto + links (+ vetores); /health |
| **v0.2** | Segundo cérebro pessoal com promoção para o time; diagnóstico de memória em três falhas; exportação completa em arquivos simples; /metrics e /graph |
| **v1** | Academia WWA+; ingestão de exportações de chat com marcação de dados sensíveis; exclusão por recibos em escala |
