# Progresso · Spec 043 (Governor e Supervisor, E3-004)

## 2026-12-01 · Sessão de código 10

**Feito**
- T001: migração `0011_governor.sql` (teto e gasto em micro-dólares, estado `escalated` com registro estruturado, gasto somado pelo
  banco a cada turno do modelo, escalada auditada em `audit_log` com o agente como autor).
- T002: preços no catálogo (`harness/pricing.ts`); kernel com `escalate` (teto antes do próximo turno; mesma ferramenta, mesmos
  argumentos em JSON canônico e mesmo resultado pela segunda vez); runner grava uso e custo; ferramenta `check` e modelo simulado com
  conferências.
- T003–T004: fila e tenant no Postgres e em memória; `runs.start` com teto em dólares (até US$ 1.000), `runs.*` com gasto e escalada.
- T005: tela "Agentes" com teto, gasto e a explicação da escalada; auditoria mostra as ações de agentes nos três idiomas. O e2e roda
  com um trabalhador do Playwright por vez (banco e fila de execuções compartilhados).

**Verificado (como uma pessoa verificaria)**
- Kernel: escala na segunda repetição, não escala com progresso, teto para antes do modelo.
- Banco: gasto igual à soma dos custos do diário; a aplicação não altera gasto nem estado; escalada pela repetição e retomada que decide
  igual depois da queda do trabalhador; auditoria com o agente como autor.
- Navegador (`apps/web/e2e/governor.e2e.ts`): conferência que não fecha vira "Precisa de você" com o resultado repetido, dois turnos do
  modelo e a entrada na auditoria; tarefa de 20 passos com teto de US$ 0,005 para antes do fim com o gasto e o teto na tela.

**Limites desta fase**
- `escalated` é final: retomar com mais orçamento ou orientação entra com o inbox (E4-003). Fallback de modelo espera provedores reais
  (spec 006). O preço do modelo simulado é fictício.
