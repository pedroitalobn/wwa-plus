# Feature Specification: Planos, cobrança e créditos (fase E2-001)

**Feature Branch**: `005-planos-creditos` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-11-30

**Status**: Draft

**Input**: feature E2-001; doc 06 §F4; ADR 024 (pagamentos multi-provedor) e ADR 074 (modelo comercial); `docs/99` #13 e #14 (catálogo
aceito e Stripe). Fora desta fase: conta de cobrança consolidada na Enterprise, orçamentos em cascata, recargas avulsas, cupons, PIX e
boleto (Asaas, Pagar.me), notas fiscais, multimoeda. O backoffice para mudar o catálogo é a spec 008 (E2-007).

## Contexto

O WWA+ cobra a plataforma em planos em dólar; o modelo de IA é pago pelo cliente na conta dele. Créditos de plataforma pagam o que roda
na nossa nuvem (hoje, a raspagem de páginas). Todo plano tem uma pessoa titular, e o provedor de pagamento só processa a cobrança:
assinatura, saldo e ledger são nossos.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Assinar um plano pago (Priority: P1)

Quem cuida da cobrança da organização vê o plano atual (Free), escolhe o Pro, paga pelo provedor e volta com o plano ativo, os créditos
do Pro na carteira e a pessoa como titular.

**Independent Test**: em ambiente de teste do provedor, assinar o Pro e ver o plano e os créditos mudarem.

**Acceptance Scenarios**:

1. **Given** uma organização no Free, **When** a pessoa com `billing.manage` assina o Pro e o pagamento é aprovado, **Then** o plano vira
   Pro, a pessoa é a titular e a carteira recebe 2.000 créditos do ciclo.
2. **Given** o pagamento recusado ou abandonado, **Then** nada muda.
3. **Given** um membro sem `billing.manage`, **Then** não vê a tela de cobrança e a API devolve `FORBIDDEN`.
4. **Given** o mesmo aviso de pagamento chegando duas vezes, **Then** os créditos entram uma vez só.

### User Story 2 - Créditos debitados pelo uso (Priority: P1)

Cada uso de um recurso de plataforma lança um débito no ledger pela tabela de tarifas (raspar uma página custa 1 crédito).

**Independent Test**: raspar uma página e ver o lançamento de débito e o saldo cair.

### User Story 3 - Franquia do Free (Priority: P1)

No Free, com os créditos do ciclo esgotados, o recurso é bloqueado com uma mensagem clara até o próximo ciclo ou até assinar um plano.

**Independent Test**: esgotar os créditos do Free e ver a raspagem recusada com `CREDITS_EXHAUSTED`, sem lançamento.

### Edge Cases

- Toda organização tem uma conta de cobrança; a primeira titular é uma dona da organização.
- Ciclo vencido: na próxima leitura começa o novo ciclo com os créditos do plano; os do ciclo anterior expiram (lançamento de expiração).
- Ledger imutável: só inserção; correções são lançamentos de ajuste.
- Débito e recurso na mesma decisão: sem saldo, nada roda e nada é lançado.
- Provedor de pagamento fora do ar: a assinatura não muda e a tela avisa.

## Requirements *(mandatory)*

- **FR-001**: Catálogo de planos como dado (nome, preço mensal em USD em centavos, créditos por ciclo, limites), com Free, Pro e Business.
- **FR-002**: Conta de cobrança por organização com plano, titular (pessoa membro), estado e ciclo atual.
- **FR-003**: Ledger imutável de créditos por conta (concessão, consumo, expiração, ajuste) com chave de idempotência.
- **FR-004**: Tabela de tarifas versionada no código; raspar uma página custa 1 crédito.
- **FR-005**: Sem saldo, recurso de plataforma bloqueado com `CREDITS_EXHAUSTED` (política "bloquear" em todos os planos nesta fase).
- **FR-006**: Pagamento por porta de provedor; Stripe (Checkout em modo de assinatura) e um provedor simulado só fora de produção.
  Confirmação pelo retorno do checkout (consulta ao provedor) e por webhook assinado.
- **FR-007**: Ver e gerir a cobrança exige `billing.manage` (dona, Admin e Faturamento). Tudo auditado na organização.
- **FR-008**: Tabelas da organização com RLS `FORCE` e membresia.

## Success Criteria *(mandatory)*

- **SC-001**: Assinar o Pro em modo de teste da Stripe muda plano, titular e créditos (verificação manual ou e2e com a chave de teste).
- **SC-002**: Cada raspagem bem-sucedida lança exatamente um débito; repetir o aviso do provedor não duplica créditos.
- **SC-003**: No Free sem saldo a raspagem é recusada e nada é lançado.
