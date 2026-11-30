# 21 · Glossário de domínio

Termos canônicos do WWA+. Pessoas, specs, código e agentes de código usam estes nomes; a coluna "Evitar" lista sinônimos que geram
confusão. Inspirado no `CONTEXT.md` do Agent of Empires. Atualize junto com qualquer spec que introduza ou mude um termo.

## Tenancy e pessoas

| Termo | Definição | Evitar |
|---|---|---|
| **Parceiro** | Revenda white-label; a WWA é o parceiro padrão | revendedor (no código) |
| **Enterprise** | Grupo empresarial que contém organizações; políticas e cobrança consolidadas | conta mãe |
| **Organização** | Uma empresa (CNPJ/EIN/VAT, país); dona de usuários, departamentos, times e contexto | empresa (no código), tenant |
| **Workspace** | Espaço de operação de uma organização: agentes, canais, inbox, conhecimento, orçamento | projeto |
| **Ambiente (live/test)** | Partição de dados e chaves de um workspace; `test` é o sandbox | modo |
| **Usuário** | Identidade global de uma pessoa | conta |
| **Titular do plano** | Usuário dono de uma assinatura | dono da conta |
| **Função** | Cargo da pessoa; agrupa roles | perfil |
| **Role** | Conjunto de permissões | papel (reservado a agentes) |
| **Permissão** | Ação `recurso.ação` do catálogo | — |
| **Principal** | Quem uma requisição representa (dono local, dispositivo, agente delegado, serviço, usuário) | — |

## Agentes e execução

| Termo | Definição | Evitar |
|---|---|---|
| **Definição de agente** | Configuração versionada: instruções, ferramentas, papel, harness, políticas | template (exceto em Packs) |
| **Instância** | Ator vivo de uma definição, com estado e caixa de entrada | agente rodando |
| **Sessão** | Um trabalho concreto de uma instância, com histórico e ambiente | — |
| **Conversa** | Objeto visível ao usuário (como um chat ou thread) onde agentes publicam por ferramenta; independe das sessões | thread do agente |
| **Sessão nativa** (`ProviderThread`) | A conversa interna do harness (Claude Code, Codex…), com cursor de sincronização | sessão do Claude |
| **Harness** | Programa que executa um agente (WWA+ Harness, Claude Code, Codex, ACP, Hermes) | runtime (ambíguo) |
| **Driver** | Adaptador que liga um harness ao host pelo contrato canônico | integração |
| **Concluído quando** | Condição verificável que encerra uma tarefa, escrita antes do trabalho | critério de aceite |
| **Preço de desfazer** | Quanto custa reverter uma ação (um clique, com limpeza, sem desfazer); define o portão | risco |
| **Selo Verificado** | Taxa de aprovação medida por juiz determinístico em casos fixos e ocultos | certificado |
| **Curador** | Agente em segundo plano que mantém skills, wiki e guias de acesso a dados a partir dos sinais e dos rastros | bibliotecário |
| **Guia de acesso a dados** | Skill que diz onde um dado mora e como consultá-lo | — |
| **UHP** (Unified Harness Protocol) | Padrão aberto de como um produto dirige um harness como tarefa (formato Responses, `harness_id`); a API pública de tarefas do WWA+ é compatível com ele | — |
| **Execução gravada** | Execução real reproduzida na Galeria sem gastar tokens nem créditos | demo |
| **Host** | Software que executa agentes e guarda os dados: desktop, headless ou gerenciado | servidor (ambíguo) |
| **Ambiente de execução** | Sandbox ou computador onde um host roda (WWA+ Cloud, máquina do usuário) | máquina |
| **Coordenador** | Agente ou fluxo que divide o trabalho e valida resultados | orquestrador |
| **Orquestrador** | Infraestrutura que executa as decisões: inicia agentes, entrega mensagens, guarda estado, recupera | coordenador |
| **Run** | Processo multiagente completo com objetivo e orçamento | job |
| **Task** | Item de um Run, com especificação, dependências e critérios de aceite | tarefa (ok em UI) |
| **Dispatch** | Uma tentativa de executar uma Task por um Worker | execução |
| **Worker** | Instância que executa um Dispatch | sub-agente (só para sub-agentes nativos do harness) |
| **Mailbox** | Caixa de entrada tipada de cada parte | fila (reservado às filas de turnos) |
| **Decision gate** | Pergunta que bloqueia uma Task até alguém decidir | — |
| **Papel** | Função do agente numa tarefa: Explorador, Bibliotecário, Oráculo, Planejador, Executor, Revisor | role (reservado a permissões) |
| **Listener** | Escuta de eventos externos com filtro que gera sinais para agentes | gatilho (ok em UI), webhook (é só uma fonte) |
| **Workflow** | Processo durável definido em código, misturando passos determinísticos e agênticos | flow, automação |
| **Turno** | Uma rodada de trabalho do agente até devolver o controle | — |

## Conduta, aprendizado e contexto

| Termo | Definição | Evitar |
|---|---|---|
| **Constituição da empresa** | Valores, políticas, alçadas, tom e risco da empresa, em camadas | prompt da empresa |
| **Juiz de política** | Modelo pequeno que revisa respostas e ações antes de saírem | moderador |
| **Laboratório de conduta** | Ambiente de cenários e testes da constituição | — |
| **Autonomia (N0–N3)** | Nível de ação sem aprovação, por tipo de tarefa | — |
| **Ledger de aprendizado** | Registro de tudo que o harness aprendeu, com origem, escopo e impacto | — |
| **Adaptador de harness** | LoRA treinado com RL dentro de um harness específico | fine-tune (genérico) |
| **Context Fabric** | Camada que entrega instruções, skills e memória a qualquer provedor | — |
| **Skill** | Procedimento reutilizável no formato `SKILL.md` | ferramenta |
| **Ferramenta** | Função chamável por um agente (MCP, conector, código) | skill |
| **Cérebro da Empresa** | Perfil, modelo semântico, conhecimento, memória e eventos de uma organização | base de conhecimento (é só uma parte) |
| **Wiki viva** | Forma markdown do Cérebro: raw/wiki/projects, uma página por entidade, com recibos; usada só pela interface do WWA+ (nenhuma ferramenta externa) | base vetorial, vault, Obsidian |
| **Recibo** | Fonte que sustenta um fato ou ligação da wiki | citação (ok em UI) |
| **Modelo de decisão** | Modelo que responde perguntas tipadas com probabilidade (ex.: Jev) | classificador (ambíguo) |
| **Mapa Vivo** | Canvas com as lentes de conhecimento e de trabalho | grafo (ok em contexto técnico) |
| **Revisão em cartas** | Propostas de fatos e ligações aceitas, recusadas ou corrigidas com um gesto | — |
| **Missão** | Meta pequena que completa o contexto da empresa | tarefa (reservado a Runs) |
| **Modelo Canônico** | Vocabulário de entidades de negócio independente de ERP | — |
| **Context Pack** | Mapeamento de um sistema (ERP, Uniq) para o Modelo Canônico | conector |
| **WWA Connector** | Componente on-premise com túnel só de saída | agente local |

## Produto e operação

| Termo | Definição | Evitar |
|---|---|---|
| **Agente de área** | Agente que lidera uma das áreas do time base e aciona especialistas | agente de departamento |
| **Especialista** | Agente focado acionado por um agente de área | sub-agente (reservado ao harness) |
| **Chefe** | Agente coordenador do time base | orquestrador |
| **Agente transversal** | Serve todas as áreas: Assistente pessoal, Tarefas em massa, Comunicações | — |
| **Pack** | Bundle instalável: agentes, workflows, skills, apps, perguntas de setup | template |
| **Galeria** | Lugar único de skills, agentes, Packs, workflows, apps, listeners e constituições prontos | marketplace (ok em marketing), loja |
| **Replicar** | Copiar um item da Galeria para a organização, com setup, conexões, conduta e teste | instalar (ok em UI) |
| **App** | Interface customizável e forkável (telas padrão, revisões, painéis) | artefato (reservado ao que o agente produz) |
| **Artefato** | Saída produzida por um agente numa sessão (documento, página, imagem) | — |
| **Artefato de tipo** | Artefato feito a partir de um tipo pronto (documento, apresentação, planilha, painel): o tipo cuida do visual, o agente escreve os dados | template |
| **Motor de fala** | Transcrição e síntese de voz do próprio WWA+ (Whisper na nossa nuvem ou no aparelho), alternativa à conta conectada | STT/TTS |
| **Batedor** | Agente de serviço que garimpa skills e agentes em alta no mercado e os traz verificados para a Galeria | scout |
| **Cartão de prévia** | O agente ou workflow proposto a partir de uma frase, pronto para ajustar, testar e publicar | template |
| **Acervo do time** | Agentes, skills, Runs e constituições compartilhados por um time ou departamento | biblioteca do time |
| **Biblioteca de arquivos** | Todos os arquivos e artefatos que a pessoa pode ver, num lugar só | drive |
| **Fila de atenção** | Tudo o que precisa de uma pessoa agora (aprovar, responder, assumir, ver), igual em todas as telas | pendências |
| **Ilha** | Pílula flutuante do desktop (no notch do MacBook) que mostra a fila de atenção e os agentes trabalhando | dynamic island |
| **Membro** | Quem faz parte da empresa no WWA+: uma pessoa ou um agente, no mesmo diretório, times e departamentos | integrante |
| **Responsável** (de um agente) | A pessoa que responde por um agente: configura, acompanha e recebe o relatório semanal; obrigatória | dono do agente |
| **Feito para mim** | Visão de tudo o que agentes fizeram a pedido ou em nome de uma pessoa, com evidência e recibo | — |
| **Time de modelos** | Preset que define modelo e esforço de cada papel (coordenador, conselheiro, executores, revisão) | configuração de modelos |
| **Revisão cruzada** | Revisão por dois modelos de fornecedores diferentes, em contextos separados, que precisam concordar | dupla revisão |
| **Gateway MCP** | Camada por onde passa toda chamada de ferramenta: guarda credenciais, aplica permissões e portões, fixa definições e registra | proxy de tools |
| **Conexão** | Uma conta ligada a um sistema (nativo, Composio, MCP, OpenAPI), com dono, escopos e agentes autorizados | integração |
| **Time ao vivo** | Tela que mostra os agentes ativos e como se relacionam, nas visões Órbita, Escritório e Lista, só com eventos reais | grafo de agentes |
| **Mini app** | Ferramenta interativa escrita por um agente, que roda isolada e só faz o que suas capacidades aprovadas permitem | widget |
| **Capacidade** | Permissão declarada no manifesto de um mini app (dados, banco, sala, agente, ações, arquivos, agenda) | — |
| **Entregável** | Artefato que exige revisão/aprovação antes de valer | — |
| **Inbox** | Lista focada de aprovações, perguntas e entregáveis que esperam por você | — |
| **Conexão** | Conta ou site conectado no hub (WhatsApp, redes, Uniq, sites) | integração (ok em UI) |
| **Provedor** | Implementação de um adaptador para um fornecedor (modelo, canal, pagamento, Uniq…) | vendor |
| **Créditos** | Unidade neutra de consumo, com preço por moeda | tokens (ambíguo com tokens de modelo) |
| **Orçamento** | Limite de créditos em cascata (conta → organização → workspace → time → agente) | cota |
| **Esforço** | Nível de raciocínio por turno (baixo, médio, alto, máximo), escolhido junto com o modelo | thinking (ok em UI) |
| **Contrato de conclusão** | Fechamento padrão: ENTREGUE · PRECISA CONFERIR · BLOQUEADO | status final |
| **Elevação** | Confirmação forte e de curta duração para ações sensíveis | sudo |
