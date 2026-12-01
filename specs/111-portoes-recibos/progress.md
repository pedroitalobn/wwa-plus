# Progresso · Spec 111 (portões pelo preço de desfazer e recibos assinados, E3-003)

## 2026-12-01 · Sessão de código 10

**Feito**
- T001: migração `0012_approvals.sql`: `run_approvals` (molde de `notes`, a aplicação só grava a decisão), estado `awaiting_approval`,
  `wwa_run_request_approval` (pedido, evento, auditoria com o agente, solta o aluguel), gatilhos da decisão (quem decidiu vem do
  contexto; evento `approval` no diário, auditoria com a pessoa, execução de volta à fila), recibo auditado (`action.executed`), cancelar
  aguardando.
- T002: `undo` nas ferramentas (ausente = sem desfazer), kernel com `request_approval`, `refuse_tool` e `issue_receipt`, uma chamada por
  vez; recibos Ed25519 por WebCrypto (`harness/receipts.ts`); `send_email` simulada sem desfazer; ação com efeito não roda sem chave de
  recibos.
- T003–T004: Postgres e memória; trabalhador com `WWA_RECEIPTS_SEED`; API `approvals.list` (`agents.run`) e `approvals.decide`
  (`agents.manage`); `runs.get` confere os recibos com `WWA_RECEIPTS_PUBLIC_KEY`.
- T005: tela "Agentes" com pedidos (Aprovar e Recusar), diário com o recibo conferido; auditoria com as novas ações nos três idiomas.

**Verificado (como uma pessoa verificaria)**
- Kernel e recibos: pedido, aprovação, recusa, recibo faltante depois de queda; assinatura adulterada, outra chave ou chave trocada
  falham.
- Banco: a aplicação não cria pedido nem escolhe quem decidiu; outro tenant não decide; decidir duas vezes é `CONFLICT`; aprovar roda
  uma vez e audita `approval.requested` → `approval.granted` → `action.executed` com recibo que confere; recusar não roda nem gera recibo;
  queda depois de rodar emite o recibo sem rodar de novo.
- Navegador (`apps/web/e2e/approvals.e2e.ts`): recusar termina sem envio e sem recibo; aprovar envia, mostra "assinatura conferida" no
  diário e as entradas na auditoria com Pessoa e Agente.

**Limites desta fase**
- Fora de produção, trabalhador e API usam uma semente fixa de desenvolvimento (`DEV_RECEIPTS_SEED`); em produção o trabalhador não sobe
  sem `WWA_RECEIPTS_SEED`, e a API só confere com `WWA_RECEIPTS_PUBLIC_KEY`.
- Regra assinada que libera uma classe de ação (autonomia N0–N3) e segunda opinião no nível "com limpeza" ficam para 047/073 e E3-007.
  Pedido aparece na tela "Agentes"; inbox e celular com E4-003/E4-004.
