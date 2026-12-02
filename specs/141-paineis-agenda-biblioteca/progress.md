# Progresso · Specs 141, 142 e 143 (painéis, agenda e biblioteca, E6-005)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001–T004: migração `0024_insights_routines_files.sql`; núcleo `insights/` com consumo (execuções, tokens dos turnos e custo estimado
  por agente, área e dia), ROI por área com linha de base declarada, rotinas (diária, semanal, a cada N horas, no fuso; próxima vez
  calculada com horário de verão), disparo pelo trabalhador uma vez por vencimento (`wwa_routine_fire`), rodar agora, pausar, retomar e
  apagar, e a biblioteca (ferramenta `save_file`, busca, prévia, apagar, espaço por agente); memória, Postgres e API.
- T005: telas "Painel" (ROI por área, consumo por agente e por dia, linha de base), "Agenda" (rotinas e histórico por dia com a nota de
  cada execução e o "concluído quando") e "Biblioteca"; links nos Ajustes.

**Verificado (como uma pessoa verificaria)**
- Núcleo: próxima vez em São Paulo e Nova York (com horário de verão), semanal e a cada N horas pulando as perdidas.
- Banco: rotina vencida dispara uma vez (a segunda chamada não dispara de novo), a próxima vez avança, o agente salva o arquivo pela
  execução e o consumo traz os tokens; RLS nas três tabelas novas.
- API: ROI sem linha de base pede a base; com 30 min e US$ 40/h, 2 entregas viram 1 hora e US$ 40; agenda com rotina, rodar agora e a
  execução ligada à rotina; biblioteca com busca, conteúdo, espaço e apagar só com `agents.manage`.
- Navegador (`apps/web/e2e/insights.e2e.ts`): entrega na área Qualidade, linha de base e retorno no Painel; tokens no consumo; rotina
  "Todo dia às 08:00", rodar agora e a nota "Precisa conferir: Arquivo ... salvo na biblioteca."; o arquivo achado e aberto na
  biblioteca. Captura do painel conferida.

**Limites desta fase**
- Receita influenciada e CSAT, uso por provedor real, alertas e tetos por time, escutas, políticas de rotina, feed ICS, pastas, favoritos
  e o limite de armazenamento do plano ficam para depois.
