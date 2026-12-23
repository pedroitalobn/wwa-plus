# Progresso · Spec 102 (Time base com o Chefe, E5-001)

## 2026-12-22 · Sessão de código 23

**Feito**
- T001–T008. Função, missão e regras de 21 áreas em três línguas (`packages/core/src/team/`), com três áreas novas para a empresa toda:
  Assistente pessoal, Tarefas em massa e Comunicações, cada uma com forma e cor próprias.
- O onboarding põe cada agente no departamento, com função e responsável. Quem já tinha organização usa "Montar o time base" na página do time.
- `split_work`: o Chefe divide, solta o trabalhador, e volta à fila quando a última parte termina. Falha, parada e agente inexistente voltam
  escritos, com o motivo.
- Página do time com organograma e edição de função e responsável; divisão ao vivo na conversa, com aprovação ali mesmo.
- API `agents.setProfile` e `runs.parts`, também no servidor MCP.

**Verificado**
- Mesmo roteiro na memória (`split.test.ts`) e no Postgres real (`tenancy.db.test.ts`): aprovação no meio, parte que trava, queda do trabalhador,
  cancelamento e duas partes terminando juntas (SC-003).
- e2e `apps/web/e2e/base-team.e2e.ts` com API, banco e trabalhador reais (SC-001 e SC-002).

**Limites desta fase**
- E5-001 segue `false`: a divisão foi vista com o modelo de demonstração, que escolhe as áreas por palavras. Falta ver um modelo de verdade
  dividindo (docs/99 #18).
- Fora: workflows e apps próprios de cada área, um Assistente pessoal por pessoa convidada, lotes com prévia e autonomia por tipo de tarefa.
