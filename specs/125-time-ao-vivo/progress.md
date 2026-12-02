# Progresso · Spec 125 (time ao vivo, E6-003)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001–T003: projeção pura `projectLiveTeam` no núcleo (nós com o estado que manda, linhas de pedido, delegação, entrega e aprovação com
  contagem na janela de 15 minutos, fila, idade e gargalo; indicadores de tarefas por hora, em andamento, aprovações e bloqueados);
  `listLiveRuns` e `listPersonNames` na memória e no Postgres; permissão nova `live.tv` (dono, admin, analista); API `live.team` e
  `live.tv`, com o modo TV redigido no servidor (sem tarefa, pessoas só com as iniciais).
- T004: tela "Ao vivo" com Órbita (Chefe no centro, áreas em órbita, pessoas na borda; linhas pela espessura do volume; losango que viaja
  só quando chega um evento novo; gargalo com "fila: N · há X min"; contorno de erro no bloqueado), Lista, painel lateral comum e modo TV
  em tela cheia. Token `--human` (cor da decisão humana) nos dois temas.

**Verificado (como uma pessoa verificaria)**
- Projeção: linhas só de eventos reais, fila e gargalo, nada se mexe sem eventos, redação do modo TV.
- Banco e API: pedido, delegação e aprovação viram linhas pelo banco com RLS; o modo TV não traz o conteúdo.
- Navegador (`apps/web/e2e/live.e2e.ts`): Chefe delega ao Caixa e o Caixa pede aprovação; a Órbita mostra as duas linhas e Ana na borda;
  o painel mostra a tarefa, com quem troca e "Aprovação de Ana Alfa"; a Lista traz o mesmo; o modo TV mostra estados e "AA", sem a
  tarefa nem o nome; aprovar some com a linha de aprovação. Capturas da Órbita e do modo TV conferidas.

**Limites desta fase**
- Escritório isométrico e replay (spec 126); canais e sistemas como nós; sync por revisão do `client-runtime` (hoje a tela lê a cada
  1,5 s); WebGL; filtros por área, departamento ou time.
