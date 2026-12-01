# Progresso · Spec 134 (visões de convivência, E5-007)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: migração `0019_agent_members.sql`: `agents.member_id` e o gatilho que cria o membro do diretório (tipo agente, responsável =
  quem criou), inclusive para os agentes que já existiam. Com isso o agente entra em times ao lado das pessoas e, quando o responsável sai,
  passa adiante pelo desligamento da spec 129.
- T002–T004: core `views/` (Feito para mim pela primeira pessoa da cadeia de quem pediu, Meus agentes pelo responsável no diretório,
  atividade de cada membro), memória, Postgres e API `views.*`.
- T005: telas "Feito para mim" (esperando por você, em andamento, entregues; fechamento, evidência, recibo, delegada em seu nome, custo),
  "Meus agentes" e "Time" (pessoas e agentes lado a lado, o que cada um está fazendo e "pedir a um agente do time").

**Verificado (como uma pessoa verificaria)**
- Core e banco: membro criado pelo banco; Feito para mim só com o que a pessoa começou; Meus agentes pelo responsável; atividade por
  membro com o que roda agora e as entregas de hoje.
- Navegador (`apps/web/e2e/views.e2e.ts`): pedir uma tarefa com critério, ver em "Feito para mim" como ENTREGUE com a evidência, ver o
  agente em "Meus agentes", colocar a pessoa e o agente num time e ver os dois lado a lado; pedir a um agente do time e ver "Fazendo
  agora".

**Limites desta fase**
- Tempo economizado (precisa de linha de base por tarefa), organograma e relatório semanal do agente ficam para depois.
