# 35 · Ilha do desktop e fila de atenção

No desktop, o WWA+ tem uma **Ilha**: uma pílula de vidro que flutua no alto da tela, por cima de qualquer aplicativo (no MacBook, encaixada
no notch). Ela mostra, sem abrir o app, o que os agentes estão fazendo e, principalmente, **o que precisa da pessoa agora**: aprovar, responder
uma pergunta, concluir um passo no navegador ou ver uma entrega. A pessoa resolve ali mesmo, em um clique, e volta ao que estava fazendo.

Referência: a "Dynamic Island" do OpenBot (só ideias; a licença dele não permite reaproveitar código, doc [05](05-referencias-open-source.md)).
O que o WWA+ acrescenta: o visual WWA (a Ilha tem a forma da **Cápsula** do design system, com a base reta), os agentes animados com a
expressão do estado real, os portões pelo preço de desfazer e uma **fila de atenção** única que alimenta a Ilha, o push, o inbox e o
celular ao mesmo tempo.

## Estados da Ilha

| Estado | Fechada (compacta) | Aberta (ao passar o mouse ou clicar) |
|---|---|---|
| **Ociosa** | O símbolo Órbita, pequeno (no MacBook, dentro do notch, sem cobrir a barra de menus) | Saudação e atalho para abrir o WWA+ |
| **Trabalhando** | Avatar do agente com a expressão "Trabalhando" e "3 agentes trabalhando" | Lista dos agentes ativos com a tarefa de cada um; clicar abre o agente; botão de parar |
| **Mensagem** | Avatar + "respondeu" + contador de não lidas | Prévia da resposta e campo para responder dali |
| **Pergunta** | Avatar + "pergunta" | A pergunta com as respostas sugeridas como botões e campo para resposta livre |
| **Aprovação** | Avatar com expressão "Atento" + "precisa de você", em laranja | O pedido em frase de gente, o preço de desfazer, **Aprovar** (laranja), Recusar e Depois |
| **Passo no navegador** | "Precisa de você no navegador" | Explica o passo (login, verificação, consentimento) e abre o navegador do agente para assumir |
| **Bloqueado ou falhou** | Avatar com expressão "Surpreso" | O motivo em linguagem simples e o botão de abrir a conversa |
| **Entregue** | Avatar com expressão "Feliz" | ENTREGUE com a evidência e o botão de abrir o artefato (doc [31](31-artefatos-e-mini-apps.md)) |

- Quando há vários itens, a Ilha mostra o mais importante e "+2 pedidos". Ordem: aprovação, pergunta, passo no navegador, falha, mensagem,
  entrega, trabalhando, ociosa.
- Abrir e fechar usa a **transição de foco** do design system (desfoque para nítido), nunca deslizar ou dar zoom.
- Fora da pílula, os cliques passam para a janela de baixo: a Ilha nunca rouba a área ao redor dela.

## Segurança das ações rápidas

- Aprovar pela Ilha passa pelos **mesmos portões** do app (doc [28](28-harness-loop-grafo.md)) e gera o mesmo recibo assinado.
- Ação **sem desfazer** acima do limite da organização (por exemplo, pagamento ou publicação externa) pede **Touch ID no Mac** ou **Windows Hello**
  quando disponível; o que tem detalhes longos (lista de arquivos, valores, destinatários) mostra "Ver no app" em vez de aprovar ali.
- **Modo privado ao compartilhar tela**: a janela da Ilha é protegida contra captura (proteção de conteúdo do sistema), então não aparece em
  reuniões e gravações; a organização pode também mandar mostrar só estados, sem conteúdo (como o modo TV, doc [32](32-time-ao-vivo.md)).
- Respeita o **modo foco / não perturbe** do sistema e o expediente da pessoa: só aprovações urgentes furam, se a pessoa quiser.

## Doca de agentes (opcional)

Uma faixa fina na borda da tela com os agentes do time (avatar animado e estado), mostrando quem espera a pessoa; clicar abre uma caixa de
envio rápida para aquele agente. Desligada por padrão; quem trabalha o dia inteiro com agentes pode ligar.

## Ajustes

Ligar e desligar, mostrar ou não quando ociosa, tamanho (largura e altura), em quais telas aparece (inclusive monitores externos), quais
organizações e workspaces aparecem (quem está em várias vê todas, com o nome de cada uma), vibração no trackpad do Mac, som (desligado por
padrão). No white-label, o símbolo Órbita dá lugar à marca do parceiro.

## A fila de atenção (a mesma em todo lugar)

A Ilha é só uma das telas de uma peça maior: a **fila de atenção** de cada pessoa, uma projeção dos eventos (doc 09) com tudo o que precisa
dela.

| Onde aparece | Como |
|---|---|
| **Ilha** (desktop) | Como descrito acima |
| **iPhone** | Live Activity e Dynamic Island do iOS, e push com ações (aprovar, responder) |
| **Android** | Notificação em andamento (live updates) e push com ações |
| **Web** | A mesma pílula no topo do app e o inbox |
| **E-mail e WhatsApp** (opcional) | Resumo de pendências para quem pedir |

- **Resolveu em um lugar, some de todos**: aprovar no celular tira o item da Ilha, do inbox e das outras notificações.
- A fila respeita permissões e a régua de visibilidade; cada item sabe de qual organização, agente e responsável é (doc [34](34-agentes-como-membros.md)).
- Os itens trazem só o necessário para decidir (frase do pedido, valor, preço de desfazer), nunca segredos.

## Cuidados por sistema (lições do OpenBot)

- **macOS**: respeitar o tamanho do notch quando ociosa; devolver o foco do teclado ao app depois de responder pela Ilha.
- **Windows**: voltar para cima das outras janelas depois de "Mostrar área de trabalho".
- **Linux**: depende do compositor; sem janelas transparentes (sessões remotas, alguns gerenciadores), cair para a bandeja do sistema e
  notificações, sem molduras pretas.
- **Desempenho**: atualizar só quando o conteúdo muda; o avatar animado pequeno usa poucos pontos e pausa quando não está visível.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 135 | **Fila de atenção** (projeção por pessoa, prioridade, resolver em um lugar e sumir de todos; alimenta inbox, push, Live Activity e Android) | MVP (E4) |
| 136 | **Ilha do desktop** (estados, ações rápidas com portões, Touch ID e Windows Hello, proteção contra captura de tela, ajustes, cuidados por sistema; pílula equivalente na web) | Com o desktop, depois do núcleo |
