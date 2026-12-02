# Progresso · Spec 015 (inbox, aprovações e handoff para pessoa, E4-003)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: migração `0015_handoff.sql`: `handled_by`/`handled_since` com guarda (só a pessoa do contexto assume conversa livre e só quem
  assumiu devolve), mensagens `held` e respostas `reply` (só quem assumiu responde), próximo turno parado com a conversa assumida,
  histórico do turno com a troca da pessoa.
- T002–T004: core (`listInbox`, `takeConversation` cancela o turno ativo, `replyAsPerson`, `releaseConversation` começa o primeiro da
  fila; `sendMessage` segura a mensagem com a conversa assumida), memória, Postgres e API `inbox.*`.
- T005: tela `/inbox` com pedidos de aprovação, lista com o estado (com o agente, com você, com outra pessoa, precisa de atenção),
  linha do tempo da conversa, assumir, responder como pessoa e devolver; auditoria com as ações de conversa.

**Verificado (como uma pessoa verificaria)**
- Core, banco e API: guardas de assumir, responder e devolver; turno cancelado ao assumir; mensagens seguradas; histórico com a troca;
  devolver começa o primeiro da fila; auditoria; outro tenant não alcança.
- Navegador (`apps/web/e2e/inbox.e2e.ts`): conversa no inbox com o agente, assumir (o turno vira "Cancelada"), a mensagem nova fica com
  a pessoa, ela responde, devolve, e o agente retoma citando a resposta da pessoa.

**Limites desta fase**
- Canais externos (WhatsApp e webchat) chegam com a Uniq (E4-001); regras automáticas de handoff e a fila de atenção unificada com
  celular ficam para E4-004.
