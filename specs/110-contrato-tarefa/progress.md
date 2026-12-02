# Progresso · Spec 110 (contrato de tarefa e fechamento com evidência, E3-002)

## 2026-12-01 · Sessão de código 10

**Feito**
- T001: migração `0013_task_contract.sql`: `done_when`, `closing` (ENTREGUE · PRECISA CONFERIR · BLOQUEADO, coerente com o estado) e
  `evidence` (só em ENTREGUE); execuções antigas recebem fechamento; claim devolve o critério; finish grava fechamento e evidência.
- T002: o kernel verifica quando o modelo diz que terminou: critério satisfeito → ENTREGUE com a evidência (ferramenta, chamada,
  resultado); sem critério → PRECISA CONFERIR; falhou → evento `verification` com ESPERADO × VISTO devolvido ao modelo; a mesma falha
  duas vezes → escala (`verification_failed`). Toda escalada fecha BLOQUEADO. `check` confere item conciliado.
- T003–T004: Postgres e memória; `runs.start` com `doneWhen` (ferramenta do harness + texto), `runs.*` com critério, fechamento e
  evidência; `agents.list` devolve as ferramentas com o preço de desfazer.
- T005: tela "Agentes" com "Concluído quando", selo de fechamento, evidência e a explicação da falha da verificação.

**Verificado (como uma pessoa verificaria)**
- Kernel: ENTREGUE só com o resultado que satisfaz o critério; feedback ESPERADO × VISTO; bloqueio na segunda falha igual; retomada
  depois de queda decide igual.
- Banco: fechamento e evidência gravados; o banco recusa fechamento incoerente com o estado e evidência fora de ENTREGUE; escalada
  auditada.
- Navegador (`apps/web/e2e/contract.e2e.ts`): ENTREGUE com a evidência na tela; PRECISA CONFERIR sem critério; BLOQUEADO com "Precisa de
  você", ESPERADO e VISTO e o evento no diário.

**Limites desta fase**
- Critério de catálogo fechado (resultado de ferramenta contém texto). O Planejador que escreve a verificação a partir do pedido, a
  verificação que precisa falhar antes do trabalho, cerca e becos dependem de modelo real (spec 006) e entram depois.
