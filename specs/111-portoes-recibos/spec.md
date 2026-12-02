# Feature Specification: Portões pelo preço de desfazer e recibos assinados (fase E3-003)

**Feature Branch**: `111-portoes-recibos` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E3-003; spec 111; doc 28 §4 (portões pelo preço de desfazer, recibo assinado Ed25519 verificável offline); ADR 079.
Fora desta fase: regra assinada por pessoa que libera uma classe de ação (autonomia N0–N3, spec 047) e Laboratório de conduta (074);
segunda opinião no nível "com limpeza" (revisão cruzada, E3-007); inbox e celular (E4-003/E4-004: o pedido aparece na tela "Agentes").

## Contexto

O agente pode sugerir uma ação, mas não decide se ela roda. Toda ferramenta declara o **preço de desfazer**: um clique, com limpeza ou
sem desfazer; preço desconhecido conta como sem desfazer. Ação sem desfazer (e-mail a cliente, pagamento, publicação) para a execução
e pede a assinatura de uma pessoa. Toda ação com efeito que rodou gera um **recibo assinado** (Ed25519) anexado à auditoria; ação
recusada não roda e não gera recibo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ação sem desfazer pede aprovação (Priority: P1)

O agente decide mandar um e-mail ao cliente. A execução para em **Aguardando aprovação**, mostrando a ação e os argumentos. Nada foi
enviado.

**Acceptance Scenarios**:
1. **Given** uma ferramenta sem desfazer (ou sem preço declarado), **When** o agente a pede, **Then** a execução fica
   `awaiting_approval` com um pedido pendente, e a ferramenta não rodou.
2. **Given** ferramentas de um clique (esperar, conferir), **Then** rodam sem pedido.

### User Story 2 - Aprovar roda a ação e gera o recibo (Priority: P1)

Quem pode aprovar (`agents.manage`) aprova; a execução volta à fila, a ação roda uma vez e o recibo assinado (execução, ferramenta, hash
dos argumentos e do resultado, quem aprovou, quando) entra no diário e na auditoria. O recibo confere com a chave pública, offline.

### User Story 3 - Recusar não roda nada (Priority: P1)

Recusar devolve ao agente "recusado pela pessoa"; a ferramenta nunca roda e não há recibo. O agente termina sem a ação.

### Edge Cases
- O trabalhador morre depois de rodar a ação e antes do recibo: quem retoma emite o recibo sem rodar a ação de novo.
- Decidir um pedido já decidido, de outro tenant ou inexistente → `NOT_FOUND`/`CONFLICT`; quem não tem `agents.manage` → `FORBIDDEN`.
- Cancelar uma execução aguardando aprovação encerra na hora.

## Requirements *(mandatory)*

- **FR-001**: Toda ferramenta do harness declara `undo`: `one_click`, `cleanup` ou `none`; ausente = `none`.
- **FR-002**: O kernel (função pura do diário) pede aprovação antes de rodar uma chamada `none` sem decisão; com aprovação, roda; com
  recusa, grava o resultado "recusado" sem rodar.
- **FR-003**: Pedido e decisão ficam no banco (`run_approvals`, molde de `notes`) e no diário; decidir devolve a execução à fila.
- **FR-004**: Toda ação `none` ou `cleanup` que rodou gera recibo Ed25519 sobre o JSON canônico, no diário e na auditoria (`action.executed`).
- **FR-005**: A API lista pedidos pendentes e decide (`agents.manage`); a tela mostra o pedido com Aprovar e Recusar e o recibo.

## Success Criteria *(mandatory)*

- **SC-001**: No navegador: pedido aparece, recusar não roda nada; aprovar roda uma vez e o recibo verificado aparece na auditoria.
- **SC-002**: No banco: o pedido sobrevive a reinício do trabalhador e a retomada não roda a ação duas vezes.
