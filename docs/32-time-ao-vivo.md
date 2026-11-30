# 32 · Time ao vivo: ver os agentes trabalhando e se relacionando

Empresas valorizam muito **ver** o time de agentes: quem está ativo, o que cada um faz, quem passa trabalho para quem e onde o trabalho
está parado. Muitos SaaS mostram grafos genéricos ou imagens de "rede neural"; alguns usam personagens em mundos de jogo isométricos. O
WWA+ faz as duas coisas com identidade própria e uma regra que os outros não seguem: **tudo o que se mexe na tela é um evento real**.

Esta visão é a lente **Trabalho** do Mapa Vivo ([25](25-grafos-faceis-e-ludicos.md)) levada ao centro do produto, com os agentes animados
do design system ([30](30-interface-e-design.md)).

## Três visões dos mesmos dados

| Visão | Para quem | O que mostra |
|---|---|---|
| **Órbita** (padrão) | Gestores e diretoria | O Chefe no centro e as áreas em órbitas, como o logo Órbita; linhas entre agentes são delegações, mensagens e entregas reais, com losangos viajando por elas; pessoas e sistemas aparecem na borda |
| **Escritório** | Todo o time, apresentações, TV na parede | Um escritório isométrico em que o chão é feito de losangos; cada área é uma sala com a sua cor; os agentes andam entre as salas levando o trabalho |
| **Lista** | Quem prefere densidade, leitores de tela, celular | A mesma informação em tabela: agente, estado, tarefa, com quem está trocando, há quanto tempo, o que espera |

As três ficam sincronizadas: escolher um agente numa visão seleciona nas outras, e o painel lateral é o mesmo da tela de controle
(estado, "concluído quando", etapas, retorno da última tentativa).

### Órbita

- **Nós**: os agentes com o corpo animado e a expressão do estado real (doc 30); pessoas como **Ponto** com as iniciais; canais e sistemas
  (WhatsApp, ERP, CRM) como ícones de vidro agregados ("WhatsApp · 6 conversas").
- **Linhas**: delegação (Chefe → área), mensagem entre agentes, entrega de artefato, pedido de aprovação (agente → pessoa, em laranja, a
  cor da decisão humana) e uso de conexão (agente → sistema). A espessura é o volume dos últimos minutos; um **losango viaja pela linha**
  a cada evento.
- **Gargalos em destaque**: quando o trabalho se acumula numa linha (aprovações esperando uma pessoa, tarefas esperando outra área), a
  linha engrossa e mostra "fila: 4 · há 22 min". Agente bloqueado ganha o contorno de erro.
- Por que não "rede neural": o design system proíbe cérebros, circuitos e hologramas como imagem de IA; e uma rede neural diz "caixa-preta",
  enquanto a Órbita diz "quem está fazendo o quê, com quem".

### Escritório

- Inspirado no **gênero** dos mundos isométricos de jogos sociais, com a identidade WWA: chão de losangos (o padrão da marca), salas na cor
  de cada área, os agentes de pontos com olhos de LED. Nada de pixel art e nada copiado de um jogo existente.
- **Movimento com sentido**: um agente sai da sala dele e leva um losango até outra sala quando entrega trabalho; volta para a mesa
  quando termina; fica sentado em "Em pausa" quando ocioso. A mesa do Chefe fica no centro.
- **Balões** (Cápsula de vidro) com a tarefa atual em poucas palavras; um ponto laranja sobre o agente quando ele espera uma pessoa.
- **Pessoas visitam**: quando alguém aprova, o Ponto da pessoa aparece na sala do agente por um instante.
- **Dia e noite** seguem o fuso do workspace; rotinas noturnas (o Curador, os resumos) aparecem trabalhando com a luz baixa.
- Zoom e arrastar; no celular, em modo paisagem.

## Modos especiais

| Modo | O que faz |
|---|---|
| **TV** | Tela cheia para a parede da empresa, alternando Órbita e Escritório; mostra **números e estados, nunca o conteúdo** das tarefas, conversas ou valores; precisa de permissão própria |
| **Replay do dia** | Uma linha do tempo que mostra o dia inteiro em 60 segundos, ou o replay de um Run específico, passo a passo |
| **Foco numa área** | Só uma área e quem se relaciona com ela |
| **Por departamento ou time** | Só as pessoas e os agentes de um departamento ou time (doc [34](34-agentes-como-membros.md)) |

## Regras

1. **Só evento real se mexe.** Cada animação corresponde a um evento do vocabulário canônico (doc 09: Run, Task, Dispatch, mensagens,
   aprovações, uso de conexão). Nada de atividade decorativa: se nada acontece, nada se mexe e os agentes descansam.
2. **Cada um vê o que pode ver.** A visão aplica o RBAC e a régua de visibilidade de times e departamentos (doc 06 F3); pessoas aparecem
   segundo a régua de visibilidade de atividade; no modo TV, nenhum conteúdo, só contagens.
3. **Acessível por padrão.** Toda visão tem a Lista equivalente; com movimento reduzido, as animações viram mudanças de estado sem
   deslocamento; cores de estado sempre acompanhadas de texto.
4. **Leve.** Eventos agregados em janelas de poucos segundos; limite de animações simultâneas; desenho em WebGL com o mesmo modelo de pontos
   dos agentes (`@wwa/agents-render`); pausa quando a aba está escondida.

## Como funciona por baixo

- Uma **projeção** do log de eventos mantém o "grafo do time ao vivo": nós (agentes, pessoas, canais, sistemas) e arestas com contagem,
  idade e fila por janela de tempo. A mesma projeção alimenta a Órbita, o Escritório, a Lista, o modo TV e o replay.
- Os clientes recebem as mudanças pelo `client-runtime` (sync por revisão, doc 09); o replay lê o próprio log.
- **Indicadores** calculados na projeção: tarefas por hora, tempo médio em cada fila, quem espera quem, custo por hora por agente (com
  permissão de consumo).

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 125 | **Projeção do time ao vivo + Órbita + Lista** (nós, arestas, filas e gargalos; painel lateral compartilhado com a tela de controle; modo TV) | MVP (E6) |
| 126 | **Escritório isométrico e replay** (salas por área, deslocamento com sentido, balões, visitas das pessoas, dia e noite, replay do dia e de Runs) | v0.2 (uma prévia para demonstração comercial antes) |
