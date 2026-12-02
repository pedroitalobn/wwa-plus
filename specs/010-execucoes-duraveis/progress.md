# Progresso · Spec 010 (execuções duráveis, E3-001)

## 2026-12-01 · Sessão de código 10

**Feito**
- T001–T003: migração `0010_agents.sql` (agentes, execuções, diário de eventos; funções do trabalhador com aluguel e fencing, papel
  `wwa_owner`); `packages/core/src/harness/` (kernel que decide o próximo passo pelo diário, runner com renovação do aluguel, modelo
  simulado determinístico, ferramenta `wait`); fila em memória e no Postgres.
- T004: `apps/worker` (laço com concorrência, SIGTERM para de pegar trabalho; o que estava rodando é retomado por outro trabalhador).
- T005: procedimentos `agents.*` e `runs.*` com `ROUTE_ACCESS`; tela `/agentes`; `pnpm dev` sobe o trabalhador.

**Verificado (como uma pessoa verificaria)**
- Banco: trabalhador morre no meio, outro retoma depois do aluguel e termina sem repetir passos; token antigo recusado (WW001); outro
  tenant não vê execução nem diário; cancelar na fila encerra na hora.
- Processo real: `apps/worker/src/worker.db.test.ts` mata o processo com SIGKILL no meio de 8 passos, sobe outro e confere passo-1…8
  uma vez cada, duas tomadas e dois eventos `resumed` (job de banco do CI).
- Navegador: `apps/web/e2e/agents.e2e.ts` cria o agente e a tarefa pela tela, mata o trabalhador, sobe outro e vê "Concluída",
  "Retomada 1 vez(es)" e 20 passos no diário.

**Limites desta fase**
- Só o modelo simulado (`simulated/scripted`): provedores reais entram com a spec 006 e dependem de chave de IA (pendência do dono do
  produto). Execuções ainda não debitam créditos (entra com E2-002/E2-003).
