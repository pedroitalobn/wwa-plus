# Feature Specification: Backoffice (fase E2-007)

**Feature Branch**: `008-backoffice` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E2-007; doc 06 §F6. Fora desta fase: realm de login separado com domínio próprio e IP allowlist, funções de staff
personalizáveis pelo motor de permissões, elevação just-in-time, faturamento e concessão de créditos, edição dos catálogos de planos,
tarifas e modelos (a tela de planos fica em leitura), parceiros white-label.

## Contexto

O time da WWA precisa enxergar os clientes para dar suporte, sem furar o isolamento entre tenants. O backoffice é um app à parte
(`apps/admin`) para pessoas de **staff**, que veem a lista de organizações e, quando precisam olhar dentro de uma, abrem uma
**impersonação somente leitura**, com motivo e prazo, registrada na auditoria do staff e na da organização, e avisada ao cliente.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver as organizações (Priority: P1)

Uma pessoa de staff entra no backoffice e vê todas as organizações com enterprise, plano, número de pessoas e de workspaces, com busca.

**Acceptance Scenarios**:

1. **Given** staff, **When** abre o backoffice, **Then** vê as organizações de todos os clientes.
2. **Given** quem não é staff (mesmo dona de organização), **Then** o backoffice recusa e nada de outro tenant aparece.

### User Story 2 - Impersonar com motivo (Priority: P1)

Staff de suporte abre "ver como cliente" numa organização dando o motivo (mínimo 10 caracteres) e o prazo (até 60 minutos). Vê os
workspaces, as pessoas, o plano e a auditoria recente, sem poder mudar nada. A ação fica na auditoria do staff e na da organização, e a
organização vê um aviso enquanto o acesso durar.

**Acceptance Scenarios**:

1. **Given** staff de suporte, **When** impersona com motivo, **Then** vê a organização em leitura e o registro aparece na auditoria do staff
   e na da organização.
2. **Given** sem motivo ou com prazo acima de 60 min, **Then** recusado.
3. **Given** o prazo vencido, **Then** a visão volta a ser recusada.
4. **Given** um membro da organização, **When** o acesso está ativo, **Then** vê o aviso "Suporte WWA com acesso de leitura" com o motivo.

### Edge Cases
- Staff de faturamento não impersona (só suporte e super admin).
- A auditoria do staff só é lida por super admin.
- Em produção, staff precisa de verificação em duas etapas ligada.

## Requirements *(mandatory)*

- **FR-001**: `staff_members` (pessoa, papel `super_admin` | `support` | `finance`); quem decide é o banco, por funções do papel `wwa_owner`.
- **FR-002**: Lista de organizações para staff, com busca.
- **FR-003**: Impersonação somente leitura com motivo, prazo de até 60 min e registro em `staff_audit_log` e em `organization_audit_log`.
- **FR-004**: Aviso ao cliente enquanto houver acesso ativo (no contexto do app).
- **FR-005**: App `apps/admin` em pt-BR, en e es.

## Success Criteria *(mandatory)*

- **SC-001**: Os dois passos da E2-007 no navegador (e2e).
- **SC-002**: Quem não é staff não lê nada pelo backoffice, nem chamando as funções do banco (teste de banco).
