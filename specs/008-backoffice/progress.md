# Progresso da spec 008 · Backoffice (fase E2-007)

## Feito (T001–T005)
- Migração `0009_staff.sql`: `staff_members` (super admin, suporte, financeiro), `staff_audit_log`, `impersonation_sessions` (somente
  leitura, motivo de 10 a 500 caracteres, prazo até 60 min) e funções do papel `wwa_owner` que conferem o staff do contexto antes de ler
  entre tenants: lista de organizações, impersonação (registra no staff e na organização) e visão de leitura da organização. A aplicação
  continua sem `BYPASSRLS` e sem acesso direto às tabelas de staff.
- Core `staff/`, provedores Postgres e memória; contrato `adminContract` servido em `/admin/rpc` (em produção, staff precisa de 2FA).
- App `apps/admin` (Vite + React, mesma UI e i18n): organizações com busca, "Ver como cliente" com motivo e prazo, visão de leitura,
  auditoria do staff para super admin.
- Aviso no app do cliente enquanto o suporte tem acesso de leitura (contexto `supportAccess`).

## Verificação
| E2-007 · passo | Resultado |
|---|---|
| Entrar como staff e ver a lista de organizações | ✅ e2e no app do backoffice (Sofia vê as 3 organizações; Ana, dona de organização, é recusada) |
| Impersonar com motivo e ver o registro na auditoria | ✅ e2e: visão de leitura com o motivo, aviso no app do cliente (Bruno) e registro na auditoria do staff (Sérgio) |

Também (banco): quem não é staff é recusado chamando as funções direto; staff não lê as tabelas de staff; sessão vencida não abre a
visão; financeiro não impersona.

## Falta (fases seguintes)
- Realm de login separado e domínio próprio com IP allowlist; funções de staff personalizáveis; elevação just-in-time; faturamento,
  créditos e edição dos catálogos (planos, tarifas, modelos); parceiros white-label.
