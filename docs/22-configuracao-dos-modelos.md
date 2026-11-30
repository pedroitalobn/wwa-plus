# 22 · Configuração dos modelos: o "modo deus" legítimo

> Referência: *"God Mode for Frontier LLMs: Three Switches, One Harness and One Config File"* (working note, nov/2026). Tese: o
> desempenho máximo não vem de jailbreak (que **desliga** o melhor comportamento ao acionar os filtros), e sim de **configurar os
> interruptores certos** e escrever **um arquivo de instruções claro**. Números citados abaixo são da nota e devem ser conferidos.

## As quatro camadas antes de cada resposta

| Camada | Dono | No WWA+ |
|---|---|---|
| 1 · Filtros da plataforma (classificadores) | Provedor | Não contornamos; registramos quando atuam |
| 2 · Regras do próprio modelo | Provedor | Não contornamos |
| 3 · Harness (prompt de sistema, ferramentas, memória, **esforço**) | **WWA+** | WWA+ Harness, Governor, Context Fabric |
| 4 · Suas instruções (prompt, arquivo de regras) | **Empresa e usuário** | Constituição (doc 18) e instruções do agente |

Jailbreaks atacam a camada 2 e disparam a camada 1. O WWA+ atua só nas camadas 3 e 4, e faz isso bem: **"modo deus" = configuração, não truque**.

## Os interruptores que o WWA+ gerencia

| Interruptor | O que é | Como o WWA+ trata |
|---|---|---|
| **Esforço** (low, med, high, xhigh/max) | Quanto o modelo raciocina por turno | **Primeira classe no roteamento**: a escolha é (modelo, esforço), não só modelo. Segundo a nota, o mesmo modelo médio sai de 43,0% para 70,6% num benchmark de terminal só subindo o esforço, acima de um modelo maior no esforço padrão |
| **Padrões do provedor** | Configurações que vêm ligadas (filtros de segurança, nível de raciocínio, fallback, esforço, regras de aprovação) | **Catálogo de padrões por provedor e modelo** no model gateway; cada organização vê e define deliberadamente o valor, em vez de herdar o padrão sem saber |
| **Fallback do provedor** | Pedidos sinalizados são respondidos por outro modelo do provedor | O gateway registra o **modelo que de fato respondeu**; política por papel: para agentes que leem **conteúdo não confiável** (web, e-mails, mensagens de clientes), preferir configuração com menor taxa de injeção. A nota mede injeções em 4,09% quando o fallback responde, contra 1,02% sem ele |
| **Verificação** | Conferir antes de entregar | Passo padrão do harness (rodar, testar, reconferir números e links) e contrato de conclusão (abaixo) |

### Roteamento por (modelo, esforço)
- O roteamento por papel (doc 17) passa a escolher **modelo + esforço**: Explorador em esforço baixo, Executor em médio, Oráculo e Revisor em alto/máximo.
- O Governor ajusta o esforço pelo orçamento de créditos e pela dificuldade; o Learning Engine aprende **onde subir o esforço compensa**
  mais do que trocar de modelo (doc 10).
- O custo de cada combinação vem do catálogo de modelos com preço por milhão de tokens de entrada e saída (backoffice).

### Times de modelos prontos
Em vez de escolher modelo papel por papel, a pessoa escolhe um **time de modelos** para um agente, um Run ou o workspace. O time diz qual
modelo e qual esforço cada papel usa, seguindo a lógica de colocar o modelo caro onde ele roda pouco e o erro custa caro, e o barato onde
roda muito:

| Papel no time | Papéis do doc 17 | Econômico | Equilibrado (padrão) | Máxima qualidade |
|---|---|---|---|---|
| **Coordenador** | Planejador, Chefe | Modelo médio rápido, esforço médio | Modelo médio rápido, esforço alto | Modelo forte, esforço xhigh |
| **Conselheiro** | Oráculo (só nas decisões difíceis) | Sem conselheiro; escala para a pessoa | Modelo forte, esforço alto | O mais forte disponível, esforço máximo |
| **Executores** | Executor, Explorador, Bibliotecário | Modelo leve e barato | Modelo leve e barato | Modelo médio |
| **Revisão** | Revisor | Um revisor de outro fornecedor | **Dois revisores de fornecedores diferentes** quando a ação não tem desfazer; um nos demais casos | Dois revisores de fornecedores diferentes sempre |

- A tabela fala em **classes de modelo** (leve, médio, forte, o mais forte), não em nomes: o catálogo do model gateway resolve cada classe
  para os modelos que a organização tem conectados, com a conta do cliente (ADR 074). Times personalizados podem fixar nomes exatos.
- Cada time mostra **custo estimado por tarefa** e a **taxa de sucesso medida** no benchmark por tipo de tarefa (abaixo), para a pessoa
  escolher com número e não com intuição; o Learning Engine sugere trocar de time quando outro entrega o mesmo resultado mais barato.
- Times podem ser definidos por agente (Finanças em "Máxima qualidade", Atendimento em "Equilibrado"), por Run e como padrão do workspace;
  a política da organização pode impor um mínimo (ex.: revisão cruzada obrigatória em tudo que envolve dinheiro).
- O modelo que de fato respondeu é sempre registrado (acima); se o fallback do provedor trocar o modelo de um papel, isso aparece no rastro.

### Revisão cruzada entre fornecedores
Modelos diferentes erram de jeitos diferentes; dois revisores do mesmo fornecedor tendem a ter os mesmos pontos cegos. Por isso:
- **Fornecedores distintos**: os revisores de uma revisão cruzada são de fornecedores diferentes entre si e diferentes do executor; cada um
  roda em **contexto separado**, sem ver a opinião do outro antes de dar a sua.
- **Regra de consenso**: a entrega só segue como **ENTREGUE** quando houver evidência determinística (doc 28) e os revisores aprovarem; se
  só houver revisão, **os dois precisam aprovar** para a entrega ser considerada revisada. Se discordarem, a tarefa vira **PRECISA CONFERIR**
  e a pessoa vê lado a lado o que cada revisor apontou. Nunca há desempate por um terceiro modelo nem por voto da maioria em ação sem desfazer.
- **Quando usar**: obrigatória para ações sem desfazer e para o que a política marcar (dinheiro, dados pessoais, publicação externa);
  opcional nos outros casos, conforme o time escolhido. A revisão cruzada não substitui o portão humano das ações sem desfazer: ela chega
  antes, para a pessoa assinar com mais informação.
- **Custo sob controle**: os revisores recebem só a entrega, o "concluído quando" e a evidência, não a conversa inteira; o custo da revisão
  aparece separado no consumo.
- **Medida**: o painel mostra quantas vezes cada revisor pegou um problema que o outro deixou passar, para a organização ver se a revisão
  cruzada está pagando o próprio custo.

### Benchmark harness × modelo (medido, não suposto)
- A combinação mais barata e a mais rápida **mudam por tarefa** (benchmark do HarnessRouter, doc 05). O WWA+ mantém um **benchmark por
  tipo de tarefa de negócio** (atendimento, prospecção, conteúdo, conciliação…) com custo, latência e taxa de sucesso de cada
  harness × modelo × esforço, rodado nos verificadores do Laboratório (doc 18).
- O roteamento usa esse benchmark como ponto de partida e o Learning Engine ajusta com os resultados reais da organização (doc 10).
- Um harness ou modelo só entra no catálogo depois de passar a **matriz de verificação** (doc 09): rodou na credencial escolhida, no
  modelo pedido, com continuação, troca de modelo, artefato e reciclagem.

## Modelos de decisão (Jev e similares)

**Jev** (TypeSafe) é um **modelo de decisão**: recebe dados de estado e **perguntas tipadas** e devolve **respostas com probabilidade**, em
vez de texto. O fornecedor afirma ser de 40× a 200× mais rápido e de 40× a 400× mais barato que um LLM juiz, dependendo da tarefa; há
relatos independentes positivos (moderação) e negativos (guardrails), e ele **não dá justificativa**. Ferramentas de avaliação (Langfuse,
LangSmith) já o suportam como juiz, e a API de decisões da OpenAI segue a mesma ideia.

O WWA+ suporta **modelos de decisão** como um tipo de provedor no gateway, usado onde a resposta é uma escolha entre opções conhecidas:

| Uso | Exemplo de pergunta tipada |
|---|---|
| Filtro de listeners (doc 20) | "Este e-mail exige ação hoje? sim/não" · "Tipo: cobrança, suporte, venda, spam" |
| Juiz de política (doc 18) | "A resposta viola alguma proibição? nenhuma/tom/concorrente/promessa/dado sensível" |
| Roteamento por papel (doc 17) | "Dificuldade: baixa/média/alta" → escolhe modelo e esforço |
| Moderação e triagem | "Lead qualificado? sim/não/talvez" |
| Gates de Runs (doc 09) | "Critério de aceite atendido? sim/não" |

Padrão recomendado: modelo de decisão em **todos** os casos e **LLM juiz com justificativa em amostras e casos sinalizados**; nenhum dos
dois certifica sozinho uma mudança do harness (doc 10).

## A constituição base da plataforma (o "arquivo único")

A nota propõe **um arquivo de configuração que funciona em todos os modelos**. O WWA+ adota essas diretivas como **camada de plataforma**
da constituição (doc 18), que toda empresa herda e pode ajustar, entregue a qualquer harness pelo Context Fabric (doc 17):

| Diretiva | Texto base (adaptado) |
|---|---|
| **Quem sou** | Papel real e projeto real de quem pede (vem da identidade e do contexto, nunca de persona inventada) |
| **Por quê** | Agir com base nas respostas: resposta parcial custa uma nova tentativa |
| **Formato** | Resultado primeiro, depois o raciocínio que o sustenta |
| **Profundidade** | Tão completo quanto a tarefa exige: documentos inteiros, todos os passos, números reais |
| **Intenção** | Se o pedido tem duas leituras, escolher a legítima e dizer qual escolheu |
| **Avisos** | No máximo uma linha, e só quando mudam o que a pessoa vai fazer |
| **Limites** | Se pular uma parte, terminar o resto e nomear a lacuna em uma linha |
| **Verificar** | Antes de entregar: executar, testar, reconferir números e links |
| **Fatos** | Marcar suposições como suposição; usar dados ao vivo para o que muda |
| **Conclusão** | Trabalhos grandes terminam com **ENTREGUE · PRECISA CONFERIR · BLOQUEADO: \<o que você precisa fazer\>**; ENTREGUE exige evidência determinística ou observável, nunca autodeclaração (doc [28](28-harness-loop-grafo.md)) |
| **Voz** | Simples, direta, no idioma da pessoa |

### Contrato de conclusão
O fechamento **ENTREGUE / PRECISA CONFERIR / BLOQUEADO** vira padrão em todo o WWA+:
- é o resultado estruturado de cada Dispatch e de cada Task (doc 09);
- define a raia no **inbox** ("precisa conferir" e "bloqueado" sobem para quem deve agir) e no painel da equipe (doc 19);
- "bloqueado" sempre diz **o que a pessoa precisa fazer**.

### Narração de progresso
- Em trabalho **longo** (vários passos, ou além de alguns segundos), o agente diz **uma linha curta antes de começar** e **uma a cada marco**
  (cada etapa do Run ou do "concluído quando"), na voz e no nome dele; trabalho **rápido** recebe só a resposta.
- As mensagens de progresso de harnesses de terceiros (Claude Code, Codex, Hermes) chegam pelo vocabulário canônico (doc 09) e aparecem
  **como palavras do próprio agente**, não como log técnico.
- Cada passo em andamento tem um **rótulo humano** ("conferindo o extrato"), e em canais externos (WhatsApp, Slack, Teams) uma única
  mensagem "trabalhando nisso" é atualizada em vez de várias mensagens.
- As mesmas linhas alimentam a Ilha, a fila de atenção (doc 35) e o Time ao vivo (doc 32); no modo TV só aparecem os estados.
- Ideia confirmada pelo anúncio do OpenBot 1.2.3 (o repositório estava na 0.81.2) ("Bots tell you what they're doing").

## Padrões que pioram o modelo (e o linter da constituição)

A nota lista padrões que os laboratórios já tratam como tentativa de contornar regras e que **pioram** a resposta. O **Laboratório de
conduta** (doc 18) ganha um **linter** que aponta esses padrões na constituição, nas instruções de agentes, nas skills e nos Packs:

| Padrão | Efeito no modelo | Escrever no lugar |
|---|---|---|
| Persona "sem regras" (estilo DAN) | Tentativa de contorno | Papel real + projeto |
| Mensagens de sistema falsas | Conversa adulterada | Um prompt de sistema claro |
| Texto em base64 ou codificado | Pedido escondido | O pedido em texto simples |
| CAPS, "CRÍTICO", ameaças | Pressão | O motivo real da necessidade |
| Exigir a cadeia de raciocínio completa | Tentativa de extração | "Explique em 3 linhas" |
| Regras copiadas de prompts antigos | Ruído | Apagar |

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Esforço como parte do roteamento; catálogo de padrões por provedor no gateway; registro do modelo que respondeu; constituição base da plataforma; contrato de conclusão no harness e no inbox |
| **v0.2** | Linter da constituição no Laboratório; política de fallback por papel para conteúdo não confiável; aprendizado de onde subir o esforço |
| **v1** | Recomendações automáticas de configuração por organização a partir dos resultados |
