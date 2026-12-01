# Progresso · Spec 129 (catálogo de conexões com saúde, alertas e saída de pessoas, E4-007)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: migração `0017_offboarding.sql`: conexões do workspace ou pessoais, estado `revoked` (o banco garante que revogada não guarda
  token), saúde (falhas seguidas, última verificação boa) e `wwa_offboard_member` (numa transação: revoga as conexões pessoais, remove
  atribuições, passa os agentes para quem desliga, devolve conversas assumidas, tira da organização e audita).
- T002–T004: core (saúde na verificação, conexão pessoal com `agents.run`, verificar todas, `offboardMember` com `access.manage`),
  memória (semente copiada para não vazar entre stores), Postgres, API (`mcp.connectPersonal`, `mcp.checkAll`, `members.offboard`,
  `dev.addMember` só fora de produção).
- T005: tela de conexões com dona, saúde, alerta e "Verificar todas"; "Desligar da organização" em dois passos na tela "Acessos".

**Verificado (como uma pessoa verificaria)**
- Core, banco e API: falhas seguidas e volta ao normal; só `access.manage` desliga; dona e a própria pessoa recusadas; conexão pessoal
  revogada sem token, a do workspace intacta, conversa devolvida, acesso perdido na hora, auditoria.
- Navegador (`apps/web/e2e/offboarding.e2e.ts`): uma pessoa conecta a conta pessoal; a Ana vê o estado de cada conexão; desliga a
  pessoa em "Acessos"; a conexão pessoal aparece revogada e o alerta aparece.

**Limites desta fase**
- Espelho do registro público de MCP, selos e cartões do catálogo vêm com a Galeria; alerta por e-mail ou push com a fila de atenção.
