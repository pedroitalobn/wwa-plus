# 45 · OpenBot por área: o que ele tem, a que distância estamos e se o nosso é fácil

Mapa de 23/12/2026, pedido pelo dono do produto: olhar o OpenBot por dentro de cada área (skills, memória, arquivos, tabelas, rotinas,
permissões, pastas, workflows, conversas, uso e provedores), com a **facilitação** como régua. O doc 44 diz *se* a feature existe; este diz
*quanto falta por dentro* e *se uma pessoa comum consegue usar*.

## O resultado

1. **O agente guarda, mas não usa o que guardou.** Memória, linhas de tabela e arquivos são gravados e aparecem nas telas, só que nenhuma
   ferramenta os devolve ao agente na tarefa seguinte. Só as skills e o Cérebro chegam até ele. É a maior distância para o OpenBot e não estava
   no doc 44, que contava a memória como pronta porque a tela existe. A spec 147 tinha deixado isso "para depois".
2. **O agente nasce fácil e depois fica travado.** A criação por objetivo é boa. Depois de publicado, só dá para trocar modelo, revisão e apps:
   nome, instruções e o quanto ele pode fazer sozinho não mudam mais.
3. **As telas existem, mas espalhadas e com palavra de técnico.** Memória, Agenda e Biblioteca não aparecem no menu, só dentro de Ajustes. Quem
   abre "Agentes" encontra "Concluído quando a ferramenta… devolver um resultado com…".
4. **Onde já estamos à frente:** permissões de pessoas e times, regras da empresa em português, retorno por área, curadoria de modelo pelo
   objetivo, workflow que se descreve em uma frase e se simula antes de ligar, tabelas com acesso por time.

| Área | Distância | O nosso é fácil hoje? | O que mais pesa |
|---|---|---|---|
| Memória | **Longe** | Não | O agente não lê o que guardou |
| Arquivos e biblioteca | **Longe** | Em parte | O agente não relê; a pessoa não envia; sem pastas |
| Pastas e organização | **Longe** | Não | Não existe em lugar nenhum |
| Rotinas e agenda | **Médio** | Em parte | Só 3 frequências, sem editar, sem modelos prontos |
| Conversas e tópicos | **Médio** | Sim | Sem renomear, fixar, arquivar, apagar e "não lida" |
| Skills | **Médio** | Não | Só entra por link ou arquivo técnico; começa vazia |
| Permissões do agente | **Médio** | Sim ao criar, não depois | Não muda depois de publicado |
| Tabelas | **Médio** (tela à frente, agente atrás) | Em parte | O agente só insere: não cria, não lê, não corrige |
| Provedores e modelos | **Médio** | Escolha sim, entrada não | Tudo começa por "cole a chave de API" |
| Primeiro uso | **Médio** | Sim | Termina no agente criado, não no primeiro resultado |
| Loja e modelos prontos | **Perto** | Sim | Poucos itens; skills e apps fora da Galeria |
| Workflows | **Perto** | Sim | Sem modelos prontos, sem "me pergunte antes", sem refazer um passo |
| Uso e custo | **Perto** | Não | "Tokens", "ROI", "linha de base" |

"Perto" é acabamento; "médio" são algumas entregas; "longe" é faltar a parte que faz a área valer.

## Como foi lido, e o que não foi

- **OpenBot** (`8090e9f`, 22/12/2026): todos os textos da interface em português das áreas abaixo, mais os trechos de arquitetura de workflows,
  pastas, tópicos e skills. Licença PolyForm Noncommercial: só a ideia (doc 05). O código dele não foi lido e o app **não foi usado**, então
  "fácil" no OpenBot é julgamento pelos textos.
- **WWA+**: contratos, motor e as telas abertas no navegador com dados de teste.
- **Orca e agentes.chat**: o levantamento do doc 44; aqui só entram quando fazem melhor que o OpenBot.

## Área por área

### Memória · longe

- **OpenBot:** o agente salva sozinho o que aprende e usa depois. Duas gavetas: "Sempre usadas" e "Usadas quando relevantes". Origem visível
  (aprendida ou incluída à mão), arquivo, desfazer, limite com aviso, memória do canal além da do agente. Tela vazia que ensina: "Diga uma vez.
  Ele vai lembrar", com exemplos.
- **Nós:** guardar, buscar, corrigir, apagar e esquecer um termo em todas (bom para LGPD; o OpenBot não mostra isso). **Falta usar**: nenhuma
  tarefa recebe as memórias.
- **Difícil hoje:** o formulário de adicionar depende de um filtro em outro cartão. A tela vazia só diz "Nenhuma memória aqui".
- **Versão simples:** *O que ele sabe*, dentro da página do agente. Uma lista e uma escolha por item: **sempre lembrar** ou **lembrar quando
  fizer sentido**. Na conversa, a linha "Guardei: …" com **Desfazer**. "Lembre que…" funciona escrevendo. O agente recebe as fixas e as que
  combinam com o pedido, e a resposta mostra qual usou.

### Arquivos e biblioteca · longe

- **OpenBot:** arquivos enviados pela pessoa e criados pelo agente no mesmo lugar; tipos (imagem, documento, planilha), mosaico, grade ou lista,
  recentes, favoritos, pastas dentro de cada agente, mover em lote, "exibir no chat", desfazer, espaço usado com limpeza.
- **Nós:** lista do que o agente salvou, filtro por agente, busca, prévia só de texto, baixar, apagar. Só texto até 200 mil letras. O agente não
  lê um arquivo que ele mesmo salvou, e a pessoa não consegue enviar um. Documentos com versão ficam em **outra** tela (Artefatos).
- **Difícil hoje:** duas telas para a mesma ideia, e nenhuma aceita um arquivo da pessoa.
- **Versão simples:** uma só **Biblioteca** no menu, com arquivos e documentos. Botão **Enviar arquivo**, o mesmo que o clipe da conversa.
  Recentes, favoritos e pastas. O agente procura e lê o que está lá. Apagar tem desfazer.

### Tabelas · médio

- **OpenBot:** o agente cria a tabela sozinho quando uma tarefa precisa e todos os agentes usam. A pessoa só vê e apaga.
- **Nós:** a pessoa cria, edita, libera por time, exporta e vê o histórico: bem à frente na tela. Atrás no uso: o agente só insere linha.
- **Difícil hoje:** começar uma tabela é montar coluna por coluna; não dá para trazer a planilha que a empresa já tem.
- **Versão simples:** **Trazer uma planilha** (as colunas saem sozinhas) ou **pedir ao agente** ("controle os pedidos de troca"). O agente
  consulta, insere e corrige, com o acesso do time dele. Fórmula fica para depois.

### Rotinas e agenda · médio

- **OpenBot:** uma vez, por hora, dias úteis, semanal, mensal, anual, intervalo e cron; entre tais horas; data para terminar; editar; testar;
  o que fazer se perdeu o horário; silêncio quando não há novidade; onde entregar; calendário por dia, semana e mês; aviso de fuso novo; status da
  rotina na lista de conversas.
- **Nós:** diária, semanal e a cada N horas; pausar, retomar, rodar agora, apagar; histórico com a nota de cada vez.
- **Difícil hoje:** não dá para corrigir uma rotina (é apagar e refazer), não há dias úteis nem mensal e a tela está escondida.
- **Versão simples:** **escrever como se fala** ("todo dia útil às 8h, resuma os pedidos atrasados") e conferir um cartão com quando, quem e onde
  avisar. Modelos prontos por área. Um interruptor, **Só me avise se houver novidade**. Calendário da semana.
- **Não copiar:** cron, script de verificação, filtro por JSON.

### Permissões · médio no agente, à frente nas pessoas

- **OpenBot:** por agente, três níveis (só o espaço dele, perguntar antes, acesso total) com aviso claro ao abrir demais, pastas liberadas e
  exceções. Um agente configurado em quatro grupos: *Cérebro, Sabe, Faz, Regras*. Entre pessoas, há proprietário, administrador e membro do servidor.
- **Nós:** três níveis na criação (só consultar, perguntar antes, fazer o que dá para desfazer), aprovação com recibo, regras da empresa, papéis,
  funções, times e visibilidade.
- **Difícil hoje:** o nível **não muda depois de publicado**. Em Acessos há "papéis" e "funções", dois nomes para quase a mesma coisa, e 16
  caixinhas como "Gerir perfis de proxy".
- **Versão simples:** o mesmo trio na página do agente, com o que muda escrito antes de confirmar. No pedido de aprovação, **Sempre permitir isto**
  (o agentes.chat tem). Em Acessos, começar por cargos prontos em frase ("Monta agentes", "Usa agentes", "Só olha") e deixar o detalhe em
  "Personalizar". **Quem usa este agente**: todos, um time ou pessoas.

### Pastas e organização · longe

- **OpenBot:** pastas de conversas e agentes até três níveis, fixar no topo ou na pasta, ordem manual ou por atividade, filtros, e dois grupos que
  sobem sozinhos: **Precisam de você** e **Não lidas**.
- **Nós:** alternar entre Agentes e Conversas, busca pelo título, agrupamento por data.
- **Versão simples:** fixar, **Precisam de você** no topo e **pasta por área**, que já existe no agente, sem a pessoa montar nada. Pasta criada à
  mão em um nível só. Três níveis de pasta é complexidade que a empresa pequena não pede.

### Conversas e tópicos · médio

- **OpenBot:** um chat principal por agente mais tópicos paralelos; renomear, arquivar, apagar com desfazer, ramificar, perguntar à parte, buscar em
  tudo, citar, mensagem sugerida, canal com vários agentes.
- **Nós:** várias conversas por agente, fila que se edita e reordena, passos à vista, uma pessoa pode assumir, painel do agente à direita. A nossa
  é mais simples: não obriga a entender "principal" e "tópico".
- **Difícil hoje:** "Enfileirar" e "Direcionar ao turno". Não dá para renomear, fixar, arquivar nem apagar.
- **Versão simples:** manter conversa como a única ideia. Menu de três pontos com renomear, fixar, arquivar e apagar (com desfazer), ponto de não
  lida e busca no que foi dito. Fila com dois botões: **Esperar a vez** e **Avisar agora**. Ramificar fica para depois.

### Skills · médio

- **OpenBot:** loja com destaques, mais usadas e verificadas; adicionar a vários agentes de uma vez; ligar, desligar, atualizar, consertar; ver
  quem usa; **Testar habilidade** já com um pedido de exemplo; criar pela conversa; usar numa mensagem com "/".
- **Nós:** por link, arquivo ou Batedor; licença e segurança conferidas (o OpenBot só revisa o que entra na loja dele); ativar por agente; busca
  única.
- **Difícil hoje:** a tela pede `SKILL.md`, "repositório", "gist" e mostra "custo de contexto: cerca de 1.200 tokens". Começa vazia: quem não sabe
  o que é skill não tem o que clicar.
- **Versão simples:** chamar de **O que ele sabe fazer**. Abrir com habilidades prontas por área, revisadas por nós. **Ensinar algo novo**: a
  pessoa descreve o jeito da empresa ou envia o procedimento, e o WWA+ escreve. **Testar** antes de ligar. O detalhe técnico vai para "Ver
  detalhes"; link e arquivo, para "Já tenho uma pronta".

### Workflows · perto

- **OpenBot:** quadro livre com nós e linhas, ciclos, imagem e vídeo, condição, aprovação, saída em vários canais, gatilho por e-mail, mensagem ou
  GitHub, seis modelos prontos, regra para "enquanto uma execução está aberta", refazer a partir de um passo. Poderoso e técnico: portas,
  conexões, campos com tipo, "LLM".
- **Nós:** a pessoa descreve, os cartões aparecem em ordem, "se / senão", simula sem efeito, liga, volta versão. **Mais fácil que o dele**; vale
  manter assim e não virar quadro.
- **Versão simples do que falta:** modelos prontos por área; o cartão **Me pergunte antes de continuar**; **Tentar de novo a partir daqui**; começar
  quando chega e-mail ou WhatsApp; e o que fazer se chegar outro enquanto o primeiro roda (**um por vez**, já escolhido).

### Uso e custo · perto

- **OpenBot:** custo e tokens por modelo, agente, dia e habilidade, de 7 dias a um ano; economia do plano contra o preço da API.
- **Nós:** por fornecedor, modelo e agente, com o que cada revisor pegou e **retorno por área**, que ele não tem.
- **Difícil hoje:** a primeira linha mostra "Tokens" e "US$ 0,0023"; o retorno só aparece se alguém souber preencher a "linha de base do ROI".
- **Versão simples:** abrir com frases: "Este mês os agentes fizeram 42 trabalhos, pouparam cerca de 18 horas e custaram R$ 31". A linha de base
  vira pergunta: **Quanto tempo isso levava antes?**, com resposta sugerida por área. Aviso quando o gasto passar do combinado. Tokens só em "Ver
  detalhes".

### Provedores e modelos · médio

- **OpenBot:** começa de graça; entra com a assinatura que a pessoa já paga (ChatGPT, Claude, Google e outras) ou com chave; várias contas; modelos
  reserva com "perguntar antes de trocar"; endereço próprio. Mas quem escolhe o modelo é a pessoa, com níveis de esforço e velocidade.
- **Nós:** 29 modelos de 11 fornecedores e a **curadoria**: o WWA+ escolhe pelo trabalho, diz o porquê e o custo, e a pessoa troca se quiser.
- **Difícil hoje:** a única porta é "Chave de API da …". Para quem não é técnico, é aqui que a implantação para. Sem modelo reserva, se o
  fornecedor cair, o agente para.
- **Versão simples:** **uma chave recomendada**, com passo a passo ilustrado e teste na hora, em vez de onze opções iguais. Modelo reserva
  escolhido pela curadoria, ligado por padrão. Assinatura pessoal na nuvem segue a matriz de termos (doc 12, ADR 036).

### Loja e modelos prontos · perto

- **OpenBot:** uma loja com Agentes, Apps e Habilidades; cada app traz pedidos de exemplo; o agente pronto já vem com rotinas.
- **Nós:** a Galeria mostra execução gravada antes de replicar e quem revisou. Só tem agentes, e poucos.
- **Versão simples:** o mesmo lugar para agentes, habilidades, rotinas e workflows prontos, por área e por necessidade ("cobrar atrasados").

### Primeiro uso · médio

- **OpenBot:** conversa curta: o que você já paga, seu nome, que tarefa assumo agora, o que faço toda segunda. Sai com a **primeira tarefa feita** e
  uma **rotina** para conferir. Promete sempre perguntar antes de alterar, enviar ou pagar.
- **Nós:** empresa pelo site e CNPJ, time base sugerido, agente pelo objetivo com duas perguntas já respondidas.
- **Versão simples:** depois de publicar, o agente propõe **três primeiros trabalhos** e, ao terminar um, oferece **fazer isso toda semana**.

## As palavras que saem

| Hoje na tela | Passa a ser |
|---|---|
| Enfileirar · Direcionar ao turno | Esperar a vez · Avisar agora |
| Execuções · Ver diário | Trabalhos · Ver passo a passo |
| Concluído quando a ferramenta devolver um resultado com | Como saber que ficou pronto? (só em "Mais opções") |
| Custo de contexto: cerca de N tokens | Some; fica em "Ver detalhes" |
| Linha de base do ROI | Quanto tempo isso levava antes? |
| Servidores MCP do workspace | Apps conectados |
| Raspar páginas da web | Ler páginas da web |
| Builder · Operador | Monta agentes · Usa agentes |
| Artefatos | Documentos, dentro da Biblioteca |
| Tarefas longas e duráveis: se o servidor cair… | O que cada agente está fazendo |

## Onde cada coisa mora

Hoje o menu tem mais de vinte entradas em três grupos fechados, e três das áreas deste mapa nem estão nele. Proposta:

- **Página do agente**, com o que só interessa a ele: *Quem ele é* (nome, instruções, modelo), *O que ele sabe* (memória, habilidades,
  arquivos), *O que ele faz* (rotinas, apps) e *O que ele pode* (autonomia, quem usa, regras). A divisão em quatro vem da ideia do OpenBot.
- **Menu**, com o que é de todos: Início, Precisam de você, Agentes e conversas, Agenda, Biblioteca, Tabelas, Workflows, Galeria e Resultados. O
  resto vai para Empresa.

## O que não copiar

Quadro livre com linhas, geração de imagem e vídeo dentro do workflow, cron, filtros por JSON, escolha manual de esforço e velocidade como passo
obrigatório, "compactar contexto" como botão, várias contas do mesmo fornecedor com estratégia de uso e três níveis de pasta. Servem a quem
programa; para a empresa que está começando, são motivo para desistir.

## A ordem muda

A leva 1 do doc 44 continua valendo, com outra ordem e três entradas novas (**em negrito**):

1. Resposta de app conectado tratada como dado (feito, spec 127).
2. **O agente usa o que guardou: memória, tabelas e arquivos** (feito em 23/12/2026, spec 170; falta ver com um modelo de verdade). É o que faz o
   agente parecer melhor a cada semana.
3. **Página do agente em quatro partes**, com editar nome, instruções e autonomia, arquivar e restaurar, e quem pode usar.
4. Conversas: renomear, fixar, arquivar, apagar, não lida, "Precisam de você" e busca no que foi dito.
5. **Rotina escrita como se fala**, com editar, dias úteis, mensal, uma vez só e "só me avise se houver novidade".
6. Tabela na resposta e tentar de novo depois de uma falha.
7. Palavras e menu desta página.
8. Convidar pessoas; relatar problema; apagar empresa e conta com prazo.

Depois, na leva 2: enviar arquivo pela conversa e Biblioteca única; habilidades prontas e "Ensinar algo novo"; trazer planilha; modelos de
workflow, "Me pergunte antes" e tentar de novo a partir de um passo; primeiros trabalhos e primeira rotina sugeridos; modelo reserva.

Nada desta lista depende de conta ou chave de fora para ser construído. O que depende da inteligência do modelo (escrever a habilidade, escolher
que memória serve) só se prova com a chave de um fornecedor (`docs/99`, item 18).
