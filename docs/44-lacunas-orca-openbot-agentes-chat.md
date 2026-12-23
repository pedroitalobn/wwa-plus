# 44 · O que Orca, OpenBot e agentes.chat têm e o WWA+ ainda não

Levantamento de 22/12/2026, feature a feature, comparado com o **código** do WWA+ (não só com o plano). Substitui o doc 39 como retrato
do que falta; o doc 39 continua valendo como mapa de arquitetura do OpenBot.

## O resultado

- Os três levantamentos somam **482 registros**: 65 o WWA+ já tem, 41 ficaram de fora de propósito e 376, juntando os repetidos, viraram
  **168 lacunas**. Delas, **66** já existem em parte, **84** só estão no plano e **18** não existem de nenhum jeito.
- **65** têm valor alto para empresas: 27 em parte, 32 só no plano e 6 sem nada.
- **25** não têm spec nem documento que as cubra (9 de valor alto). São as primeiras a decidir, porque ninguém as tinha anotado.

- **Correção de 23/12/2026:** este levantamento contou memória e tabelas como prontas porque a tela existe. O agente grava, mas não lê o que
  gravou. O [doc 45](45-mapa-openbot-por-area.md) corrige isso, detalha cada área e muda a ordem da leva 1.

## O que foi lido

| Produto | Versão | Fonte | Licença, e o que ela permite |
|---|---|---|---|
| Orca (`stablyai/orca`) | `84ba33e9` | 75 páginas de documentação | MIT: o código pode ser reaproveitado com atribuição |
| OpenBot (`nightly-labs/openbot`) | `8090e9f` | documentação e histórico de versões | PolyForm Noncommercial: só a ideia, nunca o código |
| agentes.chat (`agentes-chat/agentes-chat`) | `9c3cf54` | documentação do repositório, decisões de arquitetura e textos das telas | AGPL-3.0: só a ideia, nunca o código |

**Limites da leitura.**

- O site e a documentação on-line do agentes.chat estavam bloqueados neste ambiente. Das cerca de 270 decisões de arquitetura foram lidos
  todos os títulos, não todas as páginas.
- Algumas páginas longas do Orca foram lidas cortadas. Do OpenBot, instalação própria e webhooks foram vistos só pelos títulos das seções.
- Nenhum dos três foi instalado ou usado: vale o que a documentação deles afirma.
- No WWA+, "em parte" vem da leitura do código. Os pontos de valor alto mais básicos foram conferidos uma segunda vez; os demais, uma vez só.
- "Só no plano" muitas vezes é uma linha num documento, sem spec escrita.
- Nas tabelas, ● quer dizer que a feature foi registrada naquele produto. Sem ●, ela não apareceu na leitura, o que não prova que não exista.

## Ordem sugerida

Toda lacuna de valor alto entra em uma das seis levas. A ordem é uma proposta: nada foi construído, e cada leva começa pela spec.

### Leva 1 · O básico de um produto para empresas

Não depende de conta nem chave de fora.

- Convidar pessoas (só no plano; plano: 165)
- Editar nome e instruções depois de criado (em parte; sem plano)
- Arquivar, excluir e restaurar agente (só no plano; plano: 166)
- Renomear, arquivar, apagar e fixar conversa (em parte; plano: 082, 166)
- Tabela na resposta (em parte; plano: 120)
- Tentar de novo depois de uma falha (em parte; sem plano)
- Buscar no que foi dito (só no plano; plano: 082)
- Não lidas e silenciar (só no plano; plano: 082, doc 19)
- Marcar resposta de app conectado como dado, não ordem (em parte; sem plano)
- Relatar problema e falar com o suporte de dentro do app (só no plano; doc 19, só o rascunho do relato)
- Quem pode usar e editar cada agente (em parte; plano: 078)
- Apagar empresa e conta, com prazo para desistir (só no plano; doc 03)

### Leva 2 · A conversa no nível dos três

Dá para construir com o modelo simulado; a prova final pede a chave de um modelo.

- Anexar arquivo e imagem na mensagem (só no plano; doc 08, só no desktop)
- Agente pergunta com botões ou formulário e espera (só no plano; plano: 120)
- Resposta que vai aparecendo enquanto é escrita (em parte; sem plano)
- Plano para aprovar antes de trabalho longo (só no plano; doc 28)
- Resumir conversa longa e mostrar o espaço usado (só no plano; plano: 042)
- Gráfico, diagrama e bloco vivo na resposta (só no plano; plano: 120)
- Pedidos prontos do time (nada; sem plano)
- Agente que propõe melhorar as próprias instruções (em parte; plano: 045, 117)

### Leva 3 · Trabalho que anda sem ninguém olhando

Quase tudo é nosso; o modelo reserva e os tetos só se provam com chave real.

- Aviso no navegador, no celular e por e-mail (só no plano; plano: 040, 135)
- Primeira rotina sugerida na entrada e ao conectar um app (nada; sem plano)
- Rotina mensal, em dias úteis ou de uma vez só (em parte; plano: 141)
- Editar rotina e escolher onde entrega (em parte; plano: 141, 086)
- Criar rotina conversando (em parte; doc 37)
- Só rodar, e só avisar, quando há novidade (só no plano; plano: 086, doc 37)
- Resumo do dia e da semana enviado (só no plano; plano: 079)
- Lembrete e retorno marcado pelo agente (só no plano; plano: 079, 086)
- Agente que antecipa prazos e sugere trabalho (só no plano; plano: 079, 103)
- Aprovar vários de uma vez (nada; sem plano)
- Substituto para aprovar na ausência (nada; sem plano)
- Mandar o pedido à pessoa certa e reatribuir (em parte; docs 08 e 09)
- Aprovar sempre este tipo de ação (só no plano; plano: 047)
- Teto de gasto do mês por agente (em parte; plano: 043)
- Limite e uso por pessoa (só no plano; plano: 159)
- Modelo reserva quando o fornecedor cai ou o limite acaba (só no plano; plano: 043, 092, 081)
- Refazer a partir do passo que falhou (em parte; plano: 112)
- Repetir passo e "para cada item" (nada; plano: 139 deixou fora)

### Leva 4 · Ligado ao que a empresa já usa

Depende de contas do dono do produto: Google, Microsoft, Uniq, Slack, agregador e um serviço de busca.

- Agente pesquisa e lê a internet (em parte; ADR 022, 156)
- E-mail, agenda, arquivos e planilhas do Google (só no plano; plano: 128)
- Outlook e agenda da Microsoft (só no plano; plano: 128)
- Agente que lê, rascunha e envia e-mail de verdade (só no plano; plano: 128)
- Falar com o agente pelo WhatsApp (só no plano; plano: 063, 058)
- Falar com o agente por Slack ou Teams (só no plano; plano: 067)
- Centenas de apps por intermediário (em parte; plano: 128)
- Conectar um app no meio da conversa (em parte; plano: 127)
- Nível por ferramenta do app: ler, mudar, perguntar, bloquear (em parte; plano: 127)
- Trabalho que começa por e-mail, evento ou mudança num app (em parte; plano: 086, 065)

### Leva 5 · Pessoas e agentes no mesmo lugar

Peças maiores, todas nossas.

- Conversa com várias pessoas e agentes (só no plano; plano: 077, 085)
- Resposta sem precisar escolher o agente (em parte; doc 13)
- Agente pergunta a outro e espera a resposta (em parte; plano: 066)
- Quadro de tarefas de pessoas e agentes (nada; sem plano)
- Quem vê cada página, arquivo e artefato (em parte; plano: 143)
- Pastas, versões, lixeira e envio pela pessoa (em parte; plano: 143)
- Editar documento à mão, junto com o agente (em parte; plano: 121)
- Ler e devolver Word e Excel (em parte; plano: 121)
- Planilha com fórmulas (só no plano; plano: 121)
- Link público de documento e apresentação (em parte; plano: 123)
- Painel montado e atualizado pelo agente (em parte; plano: 121)

### Leva 6 · Projetos grandes

Cada um é um projeto próprio e pede decisão antes de começar.

- Navegador que o agente dirige e a pessoa assume (só no plano; plano: 034, 146)
- Cofre de logins, cartões e contatos (só no plano; plano: 146, 081)
- App de celular (só no plano; plano: 039)
- Ditado e mensagem de voz (só no plano; plano: 155)
- Entrar com a conta da empresa (SSO) e saída automática (só no plano; plano: 028)
- Backup com restauração testada (só no plano; plano: 167)

## Dois pontos que pedem atenção antes dos outros

- **Resposta de app conectado volta ao agente sem marca de "isto é dado, não ordem".** O Cérebro e a revisão cruzada marcam; o app conectado
  não (`packages/core/src/mcp/tools.ts`). Um texto malicioso dentro de um app pode tentar dar ordens ao agente. A aprovação de ações sem volta
  limita o estrago, mas a marca é barata e deveria existir.
- **Conversa longa perde o começo sem avisar.** O agente recebe as últimas 40 trocas (`packages/db/migrations/0041_conduct.sql`); o que passa
  disso some, e a tela não diz.

## A lista completa

**Hoje**: em parte, só no plano, nada. **Plano**: número da spec em `specs/README.md` ou documento em `docs/`. **Valor**: para a empresa que
usa o WWA+, na nossa avaliação.

### Conversa com o agente (23)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Resposta que vai aparecendo enquanto é escrita** | | | ● | em parte | Os passos aparecem ao vivo; o texto só surge pronto no fim | sem plano | alto |
| **Anexar arquivo e imagem na mensagem** | ● | ● | ● | só no plano | A mensagem só aceita texto; arquivo entra só pelo Cérebro | doc 08, só no desktop | alto |
| **Agente pergunta com botões ou formulário e espera** | ● | ● | ● | só no plano | Ele só pede aprovação de ação; dúvida vira texto solto | 120 | alto |
| **Tabela na resposta** | | ● | ● | em parte | Título, lista, código e link funcionam; tabela aparece como texto com barras | 120 | alto |
| **Gráfico, diagrama e bloco vivo na resposta** | ● | ● | ● | só no plano | Nada na conversa; mini app e artefato ficam em outra tela | 120 | alto |
| **Plano para aprovar antes de trabalho longo** | ● | ● | | só no plano | O agente começa direto | doc 28 | alto |
| **Resumir conversa longa e mostrar o espaço usado** | ● | ● | | só no plano | O agente leva as últimas 40 trocas; o que passa disso some sem aviso | 042 | alto |
| **Buscar no que foi dito** | ● | ● | ● | só no plano | A busca da lateral olha só título e agente | 082 | alto |
| **Renomear, arquivar, apagar e fixar conversa** | ● | ● | ● | em parte | Só dá para tirar mensagem da fila | 082, 166 | alto |
| **Não lidas e silenciar** | ● | | ● | só no plano | A lista não diz o que é novo | 082, doc 19 | alto |
| **Tentar de novo depois de uma falha** | ● | ● | | em parte | O trabalho sobrevive à queda do servidor; falta o botão para a pessoa | sem plano | alto |
| **Pedidos prontos do time** | ● | | | nada | Só as três tarefas sugeridas na criação do agente | sem plano | alto |
| Lista do que ainda falta fazer, com andamento | ● | ● | ● | em parte | Mostra o que já foi feito e as partes divididas pelo Chefe; falta o que vem pela frente e a duração | doc 28 | médio |
| Mencionar pessoa, agente ou arquivo com @ | ● | ● | ● | só no plano | Nada no campo de mensagem | 077 | médio |
| Chamar skill ou comando pelo campo | ● | ● | ● | nada | A skill liga por agente, não por pedido; sem rascunho salvo | sem plano | médio |
| Próxima mensagem sugerida | | ● | | só no plano | Nada | doc 19 | médio |
| Pergunta ao lado, sem interromper | ● | ● | | só no plano | Nada | 079 | médio |
| Citar mensagem, link para ela e reagir | ● | ● | ● | nada | A conversa tem endereço, a mensagem não | sem plano | médio |
| Continuar outra conversa a partir de um ponto | ● | ● | ● | só no plano | Nada | 077 | médio |
| Copiar e exportar a conversa | ● | | | nada | Nada | sem plano | médio |
| Rascunho guardado e envio quando a internet volta | ● | | | só no plano | Nada | 037 | médio |
| Estilo de resposta por pessoa | | | ● | só no plano | Só pelas regras da empresa | 011 | baixo |
| Prévia de link e imagem na resposta | | | ● | nada | Imagem não aparece | sem plano | baixo |

### Agentes (17)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Editar nome e instruções depois de criado** | | ● | ● | em parte | Muda função, responsável, modelo, apps e revisão; nome e instruções ficam presos | sem plano | alto |
| **Arquivar, excluir e restaurar agente** | | ● | ● | só no plano | Só dá para pausar | 166 | alto |
| **Quem pode usar e editar cada agente** | ● | ● | ● | em parte | A permissão vale para todos os agentes do workspace | 078 | alto |
| **Agente que propõe melhorar as próprias instruções** | | ● | ● | em parte | Ele guarda lembranças e o Curador corrige páginas; não aprende sozinho com correção nem recusa | 045, 117 | alto |
| **Agente que antecipa prazos e sugere trabalho** | ● | ● | | só no plano | Só trabalha quando alguém pede ou agenda | 079, 103 | alto |
| **Lembrete e retorno marcado pelo agente** | | ● | ● | só no plano | Só rotina fixa criada pela pessoa | 079, 086 | alto |
| **Resumo do dia e da semana enviado** | | | ● | só no plano | Existe a tela "feito para mim", mas ninguém recebe nada | 079 | alto |
| Duplicar agente | | ● | ● | só no plano | Só se copia da Galeria | 078 | médio |
| Agente que cria e organiza outros agentes | | ● | ● | só no plano | O Chefe divide trabalho, não monta nem ajusta o time | 082 | médio |
| Ensinar mostrando como se faz | | ● | | só no plano | Nada | 140 | médio |
| Parar uma tarefa só pelo painel ao vivo, com motivo | | | ● | em parte | Para o agente ou todos, sem guardar o motivo | 163 | médio |
| Mudar vários agentes de uma vez | | ● | ● | em parte | Há padrão para os novos; os atuais mudam um a um | sem plano | médio |
| Lista do que falta para o agente funcionar | ● | | ● | em parte | Aparece só na criação | sem plano | médio |
| Publicar agente próprio como modelo ou arquivo | | ● | ● | só no plano | A Galeria só tem o que a WWA+ cadastra | 094, 078 | médio |
| Trazer agente de outro produto | ● | ● | ● | só no plano | Nada | 144 | médio |
| Escolher esforço e velocidade por agente | | ● | ● | em parte | Vem do time de modelos escolhido | 092 | baixo |
| Avatar escolhido pela pessoa | ● | | ● | em parte | O avatar vem da área | 011 | baixo |

### Trabalho em grupo (11)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Conversa com várias pessoas e agentes** | ● | ● | ● | só no plano | É uma pessoa com um agente; colega só entra pelo Inbox | 077, 085 | alto |
| **Resposta sem precisar escolher o agente** | | ● | ● | em parte | O Chefe recebe e divide; não há escolha automática direta | doc 13 | alto |
| **Quadro de tarefas de pessoas e agentes** | ● | ● | ● | nada | Há Inbox, time ao vivo e "feito para mim", mas nenhuma lista de tarefas com responsável e prazo | sem plano | alto |
| **Agente pergunta a outro e espera a resposta** | ● | ● | | em parte | A delegação comum segue sem esperar; só a divisão do Chefe junta os resultados | 066 | alto |
| Tarefas com dependência entre si | ● | | | só no plano | As partes do Chefe não têm ordem | 066 | médio |
| Entrar no trabalho de um ajudante ou passar a conversa inteira | ● | | | em parte | Vê a parte, não escreve nela | 068 | médio |
| Mesma tarefa em vários agentes, para comparar | ● | | | só no plano | Nada | 069 | médio |
| Rascunho que só vale depois de aceito | ● | | | só no plano | Nada | 069 | médio |
| Missão longa com objetivo, plano e entregas num lugar | ● | | ● | em parte | Há workflow e divisão, sem um objetivo único | doc 28 | médio |
| Convidar gente de fora para uma conversa | | | ● | nada | Link externo só para mini app | sem plano | médio |
| Setores que juntam agentes, pessoas e conversas | | | ● | em parte | Departamentos existem; a lateral não agrupa por eles | 082 | baixo |

### Aprovações e segurança (15)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Aprovar vários de uma vez** | | | ● | nada | Um por um | sem plano | alto |
| **Substituto para aprovar na ausência** | | | ● | nada | Nada | sem plano | alto |
| **Mandar o pedido à pessoa certa e reatribuir** | ● | | ● | em parte | Qualquer pessoa com permissão decide | docs 08 e 09 | alto |
| **Aprovar sempre este tipo de ação** | | ● | ● | só no plano | Decide uma vez; liberar exige mudar regra ou autonomia | 047 | alto |
| **Nível por ferramenta do app: ler, mudar, perguntar, bloquear** | | ● | ● | em parte | O nível é por agente e por regra | 127 | alto |
| **Marcar resposta de app conectado como dado, não ordem** | ● | | | em parte | O Cérebro e a revisão marcam; o app conectado não. A aprovação limita o estrago | sem plano | alto |
| **Cofre de logins, cartões e contatos** | ● | ● | ● | só no plano | Só chaves de modelo e conexões são guardadas cifradas | 146, 081 | alto |
| **Quem vê cada página, arquivo e artefato** | | | ● | em parte | Tabelas têm acesso por time; o resto segue a régua geral | 143 | alto |
| Escolher entre opções dentro do processo | ● | | | em parte | Só sim ou não | 139 | médio |
| Auditoria com filtro e exportação | | | ● | em parte | Mostra as 100 últimas, sem filtro | 159 | médio |
| Mostrar em nome de quem o agente agiu | ● | | | em parte | A cadeia de quem pediu existe por dentro | 127 | médio |
| Tomar o acesso de volta em um passo | ● | | | em parte | Parar existe; trocar segredos é um a um | 081 | médio |
| Assistente que aprova o que tem pouco risco | | | ● | em parte | Regras e revisão por outros modelos existem | sem plano | médio |
| Pagamento pelo agente, com aprovação | | ● | | só no plano | Nada | 146 | médio |
| Lista de endereços que o agente pode acessar | | | ● | em parte | Endereços internos já são barrados | doc 08 | médio |

### Avisos (4)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Aviso no navegador, no celular e por e-mail** | ● | ● | ● | só no plano | Pedido parado só é visto com a tela aberta | 040, 135 | alto |
| Aprovar ou responder pelo próprio aviso | | ● | ● | só no plano | Nada | 040, 136 | médio |
| Escolher avisos, sons e horário de silêncio | ● | | ● | só no plano | Nada | 040 | médio |
| Fila única com filtro, adiar e histórico | ● | | ● | em parte | A fila existe, só do workspace aberto | 135 | médio |

### Rotinas e processos (18)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Rotina mensal, em dias úteis ou de uma vez só** | ● | ● | | em parte | Diária, semanal e a cada N horas | 141 | alto |
| **Editar rotina e escolher onde entrega** | ● | ● | ● | em parte | Pausa, roda e apaga; mudar é apagar e refazer | 141, 086 | alto |
| **Criar rotina conversando** | ● | | | em parte | Só pelo formulário | doc 37 | alto |
| **Só rodar, e só avisar, quando há novidade** | ● | ● | ● | só no plano | Roda e gasta sempre | 086, doc 37 | alto |
| **Trabalho que começa por e-mail, evento ou mudança num app** | ● | ● | ● | em parte | Só o endereço que outro sistema chama, e só para workflow | 086, 065 | alto |
| **Primeira rotina sugerida na entrada e ao conectar um app** | | ● | ● | nada | Nada | sem plano | alto |
| **Repetir passo e "para cada item"** | | ● | | nada | Passos são tarefa e decisão, em sequência | 139 deixou fora | alto |
| **Refazer a partir do passo que falhou** | | ● | | em parte | Começa do início | 112 | alto |
| Mudar um processo pronto conversando | | ● | | em parte | A frase cria; ajustar é pelos cartões | 139 | médio |
| Modelos prontos de processo | | ● | | só no plano | Só frases de exemplo | 137 | médio |
| Execução perdida, várias ao mesmo tempo e falhas seguidas | ● | ● | | em parte | A perdida roda uma vez ao voltar, sem escolha | 141 | médio |
| Rotina que continua a mesma conversa | ● | | | nada | Cada vez começa do zero | sem plano | médio |
| Testar rotina sem efeito | | | ● | em parte | Workflow simula; rotina não | 141 | médio |
| Calendário por semana e mês, com agenda externa | | ● | ● | em parte | Lista de rotinas | 141 | médio |
| Agente que cria e roda processos | | ● | | só no plano | Nada | 087 | médio |
| Trocar o segredo do endereço e ver as chamadas recebidas | ● | | | em parte | Trocar é apagar e criar | 007 | médio |
| Canvas livre de processo | | ● | | em parte | Cartões verticais, por escolha | 139 | baixo |
| Levar um processo em arquivo | | ● | | só no plano | Nada | 145 | baixo |

### Canais, apps e internet (19)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Agente pesquisa e lê a internet** | | ● | ● | em parte | A leitura de página existe para a pessoa, não como ferramenta do agente; busca não existe | ADR 022, 156 | alto |
| **E-mail, agenda, arquivos e planilhas do Google** | ● | ● | | só no plano | Gmail e Drive aparecem no catálogo sem conectar | 128 | alto |
| **Outlook e agenda da Microsoft** | | ● | | só no plano | Nem está no catálogo | 128 | alto |
| **Agente que lê, rascunha e envia e-mail de verdade** | | ● | ● | só no plano | A ferramenta de e-mail é simulada | 128 | alto |
| **Falar com o agente pelo WhatsApp** | | ● | ● | só no plano | A Uniq só manda o código de entrada | 063, 058 | alto |
| **Falar com o agente por Slack ou Teams** | ● | ● | | só no plano | Slack aparece no catálogo sem conectar | 067 | alto |
| **Centenas de apps por intermediário** | ● | ● | ● | em parte | 25 apps no catálogo, 6 deles ainda sem conexão | 128 | alto |
| **Conectar um app no meio da conversa** | ● | ● | ● | em parte | Só na criação do agente | 127 | alto |
| Caixa de e-mail da equipe dentro do produto | | ● | | nada | Nada | sem plano | médio |
| Várias contas no mesmo app | ● | ● | ● | em parte | Uma do workspace e uma por pessoa | 127 | médio |
| Conexão com chave ou cabeçalho próprio | | | ● | só no plano | Só login do serviço ou aberta | 127 | médio |
| Consulta ao banco de dados do cliente | | | ● | só no plano | Nada | 021, 029 | médio |
| Publicar e responder em redes sociais | | ● | ● | só no plano | Nada | 060 | médio |
| Pacote com app, skill e agente juntos | | | ● | só no plano | A Galeria traz o agente sem o app | 137 | médio |
| Skill com editor, versões e atualização | ● | | ● | em parte | Entra por link ou arquivo; atualizar é tirar e pôr | 045 | médio |
| Loja pública e catálogo privado da empresa | ● | ● | | em parte | Galeria só para quem entrou, igual para todos | 137, 094 | médio |
| Telegram e Discord | ● | ● | | só no plano | Nada | 057 | baixo |
| Robô que posta na conversa | | | ● | em parte | Há API e avisos de saída | 007 | baixo |
| Ferramentas no computador da pessoa | ● | ● | | só no plano | Nada | 130 | baixo |

### Navegador, computador e voz (8)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Navegador que o agente dirige e a pessoa assume** | ● | ● | ● | só no plano | Nada; só leitura de página | 034, 146 | alto |
| **Ditado e mensagem de voz** | ● | ● | ● | só no plano | Nada | 155 | alto |
| Extensão do Chrome e navegador da própria pessoa | | ● | ● | só no plano | Nada | 150 | médio |
| Agente que roda código e comandos num ambiente isolado | ● | | ● | só no plano | Nada | 053 | médio |
| Agente no computador da pessoa ou da empresa | ● | ● | ● | só no plano | Nada | 036 a 038, 157 | médio |
| Conversa por voz ao vivo e chamada | | ● | ● | só no plano | Nada | 155 | médio |
| Agente na reunião, com resumo e tarefas | | ● | ● | só no plano | Nada; o Fireflies pode ser ligado como app | 155 | médio |
| Apontar um pedaço da tela ou da página | ● | ● | | só no plano | Nada | doc 19 | baixo |

### Arquivos, documentos e painéis (14)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Editar documento à mão, junto com o agente** | ● | | ● | em parte | A pessoa comenta e o agente reescreve | 121 | alto |
| **Ler e devolver Word e Excel** | | ● | ● | em parte | Lê documentos no Cérebro; devolve texto, PDF e PowerPoint | 121 | alto |
| **Planilha com fórmulas** | ● | ● | ● | só no plano | Tabelas da organização, sem fórmula nem importação | 121 | alto |
| **Link público de documento e apresentação** | ● | ● | ● | em parte | Só mini app | 123 | alto |
| **Pastas, versões, lixeira e envio pela pessoa** | ● | ● | ● | em parte | A biblioteca lista, busca, baixa e apaga | 143 | alto |
| **Painel montado e atualizado pelo agente** | | ● | ● | em parte | O mini app cobre uma parte; o painel atual é fixo | 121 | alto |
| Gerar imagem e vídeo | | ● | ● | só no plano | Nada | 095 | médio |
| Site permanente com endereço próprio | | ● | | em parte | Mini app publicado por até 90 dias | 123 | médio |
| Comentar em imagem, vídeo e PDF | ● | | ● | nada | Comentário só em texto | sem plano | médio |
| Comentários em lote e quem escreveu cada trecho | ● | | | em parte | Um por vez; autoria por versão | 080 | médio |
| Página da empresa escrita e editada livremente | | | ● | em parte | O Cérebro gera páginas com fonte | 097 | médio |
| Busca que entende sinônimo e erro de digitação | | | ● | só no plano | A busca do Cérebro é por palavra | 097 | médio |
| Quadro livre de desenho | | | ● | só no plano | Nada | 080 | baixo |
| Guardar arquivos no armazenamento do cliente | | | ● | só no plano | Ficam no nosso banco | 143 | baixo |

### Memória (4)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| O que o agente sabe de cada pessoa | | | ● | só no plano | A memória é por agente | 109 | médio |
| Memória fixa, por busca e arquivada | | ● | | nada | Tudo entra igual | sem plano | médio |
| Motores de memória de terceiros | | ● | | só no plano | Nada | 109 | baixo |
| Aprender com a navegação da pessoa | | ● | | nada | Nada, e pede cuidado com privacidade | sem plano | baixo |

### Modelos e gasto (7)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Modelo reserva quando o fornecedor cai ou o limite acaba** | ● | ● | ● | só no plano | Na escolha ele já pega o que está disponível; no meio do trabalho não troca | 043, 092, 081 | alto |
| **Teto de gasto do mês por agente** | ● | | ● | em parte | O teto é por tarefa | 043 | alto |
| **Limite e uso por pessoa** | | | ● | só no plano | O uso é por modelo e agente | 159 | alto |
| Usar a assinatura de IA que a pessoa já paga | ● | ● | ● | só no plano | Só chave de API | 054 | médio |
| Voltar sozinho quando o limite renova | ● | | ● | em parte | Para e espera a pessoa | 043 | médio |
| Trocar o motor do agente (Claude Code, Codex, Hermes) | ● | | | só no plano | Só troca o modelo | 031, 055 | médio |
| Modelo local ou endereço próprio | | ● | ● | só no plano | Nada em produção | 051 | baixo |

### Empresa e conta (9)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Convidar pessoas** | | ● | ● | só no plano | Em produção não há como chamar um colega | 165 | alto |
| **Entrar com a conta da empresa (SSO) e saída automática** | ● | ● | | só no plano | Login comum e passkey | 028 | alto |
| **Apagar empresa e conta, com prazo para desistir** | | ● | ● | só no plano | Nada | doc 03 | alto |
| Entrada guiada pelas tarefas da empresa | | ● | | em parte | Lê site e CNPJ e sugere o time | 105 | médio |
| Exportar tudo da empresa | | ● | ● | só no plano | Só tabela em CSV e documento um a um | 145 | médio |
| Transferir a propriedade da empresa | | ● | | nada | Nada | sem plano | médio |
| Marca, cor e endereço próprios | | ● | ● | só no plano | Só Roxo e Papel | 009 | médio |
| Créditos avulsos, cupom e indicação | | ● | ● | em parte | Créditos vêm do plano | doc 06 | médio |
| Regras instaladas pela TI | ● | | | só no plano | Nada | 052 | médio |

### Aplicativos e interface (8)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **App de celular** | ● | ● | ● | só no plano | O site se adapta e pode ser instalado | 039 | alto |
| App de computador completo | ● | ● | ● | em parte | Abre o site numa janela; sem instalador, aviso nem atualização | 049, 136 | médio |
| Entrar no celular lendo um código | ● | ● | ● | em parte | O código de pareamento existe para apps externos | 038 | médio |
| Compartilhar de outro app para o agente | | ● | ● | nada | Nada | sem plano | médio |
| Paleta de comandos (Ctrl+K) e atalhos | ● | ● | ● | só no plano | Só Enter envia | 082 | médio |
| Telas vazias com exemplos | | ● | | só no plano | Só o início sugere | 153 | médio |
| Seguir o tema do sistema | ● | ● | | em parte | Roxo ou Papel, à mão | sem plano | baixo |
| Mais idiomas | | ● | ● | em parte | Português, inglês e espanhol | doc 14 | baixo |

### Suporte e operação (11)

| Feature | Orca | OpenBot | agentes.chat | Hoje | O que existe e o que falta | Plano | Valor |
|---|:-:|:-:|:-:|---|---|---|---|
| **Relatar problema e falar com o suporte de dentro do app** | ● | ● | ● | só no plano | O backoffice vê a conta, mas o cliente não tem como chamar | doc 19, só o rascunho do relato | alto |
| **Backup com restauração testada** | | | ● | só no plano | Depende do painel de hospedagem | 167 | alto |
| Página pública de situação | ● | ● | | só no plano | A tela existe só para quem entrou | 153 | médio |
| Novidades da versão, avisos e acesso antecipado | ● | ● | | só no plano | Nada | 153, 161 | médio |
| Central de ajuda | | | ● | só no plano | Nada | doc 14 | médio |
| Medição de uso e de erros, com opção de desligar | ● | | ● | só no plano | Só registro local | 050 | médio |
| Limpeza automática do que é antigo | ● | | | só no plano | Nada | 166 | médio |
| Suspender conta e operar por API | | | ● | em parte | O backoffice só lista e visita | 008 | médio |
| Instalar no servidor do cliente | ● | ● | ● | em parte | Há guia de deploy, sem instalador nem licença | 027, 158 | médio |
| Escolher a região dos dados | | ● | | só no plano | Nada | 061 | médio |
| Operar tudo pela linha de comando | ● | ● | | em parte | Estado, contexto, login e MCP | doc 33 | baixo |

## Onde o WWA+ já está no nível deles

Verificado no código: fila de mensagens que se edita e reordena, trabalho que continua depois de queda do servidor, aprovação na conversa com
recibo assinado, regra da empresa que vira verificação automática, revisão cruzada por outros modelos, quarentena de ferramenta que mudou,
memória que a pessoa lê, corrige e apaga, rotinas no servidor com fuso, versões de workflow com volta, tabelas da organização, uso por agente
e modelo, auditoria, servidor MCP e API de tarefas para outras IAs, papéis próprios com permissões finas, criação de agente por conversa e
skills por link.

## O que ficou de fora de propósito

- **Programação:** terminal ao lado da conversa; ferramentas de programação; ligação com GitHub, GitLab e Bitbucket; sessões de código e apps de programação; extensões do Chrome no navegador interno; controlar celular ou simulador; editor de código e cadernos; pull request, commit e revisão de código; vários repositórios e configuração por projeto; terminal completo; conectar a servidores por SSH, WSL e túnel de portas; eventos do GitHub, Linear e Jira; criar e publicar extensão.
- **Uso pessoal e conversa social:** notas e saúde pessoais; cenários animados de fundo; trazer notas do Obsidian e espelhar no Git; uso pessoal, sem equipe; conversa direta entre duas pessoas; reações, emoji, GIFs e figurinhas; quem está digitando, online e status próprio; permissões por canal e canal só de leitura; enquete e pedido de localização na conversa; um agente responde pelo canal e os outros podem se calar; foto e apresentação das pessoas.
- **Só faz sentido com agente no computador da pessoa:** celulares Android e iPhone para agentes; manter o computador ligado enquanto há trabalho; sair pela internet da pessoa ou por endereço escolhido; confiança em pasta antes de agir; uso de memória e processador por agente; pôr agentes parados para dormir.
- **Outros:** resolver verificação de robô; carteira de criptomoeda do agente; cadastro simples de clientes e contatos; motivo ao cancelar; trocar de empresa e usar várias contas; triagem de contas suspeitas e acesso antecipado; iMessage e Lark/Feishu; ver em tamanho de celular; prateleira de downloads; abas, divisões e várias janelas; busca dentro dos ajustes.

Dois deles são decisão, não prioridade: burlar verificação de robô (o doc 41 proíbe; a pessoa assume) e CRM próprio (a Uniq faz esse papel,
doc 16).
