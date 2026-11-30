# Implementation Plan: Planos, cobrança e créditos (E2-001)

**Branch**: `005-planos-creditos` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

## Summary

Migração `0006_billing.sql`: `plans` (catálogo global, semeado com Free, Pro e Business), `billing_accounts` (uma por organização, titular,
plano, ciclo, ids no provedor) e `credit_ledger` (só inserção, idempotente). Core `billing/` com catálogo de tarifas, saldo do ciclo,
renovação, cobrança de créditos e a porta `PaymentProvider`. Adaptadores: Stripe (REST por `fetch`, sem SDK) e simulado. A raspagem
debita 1 crédito antes de rodar, na mesma transação que confere o saldo. Tela "Cobrança" e rota de webhook.

## Decisões (research)

- **R1 · Stripe por REST**: `fetch` com `application/x-www-form-urlencoded` e verificação do webhook (`Stripe-Signature`, HMAC-SHA256)
  feita por nós; evita um SDK grande e mantém o fornecedor só em `packages/adapters/src/providers/payments/stripe/`.
- **R2 · Confirmação sem depender do webhook**: o retorno do Checkout traz o id da sessão; a API consulta a Stripe e aplica. O webhook faz o
  mesmo para renovação e cancelamento. Ambos idempotentes pela referência do evento no ledger.
- **R3 · Saldo do ciclo**: soma do ledger com `cycle_start` igual ao ciclo atual da conta; virar o ciclo lança a expiração do saldo positivo e
  a concessão do novo ciclo (Free renova sozinho a cada 30 dias; pagos renovam pelo aviso do provedor).
- **R4 · Débito antes do recurso**: reserva e liquidação ficam para quando houver custo variável; com tarifa fixa, debitar antes (e estornar
  se o recurso falhar) é simples e nunca deixa uso sem lançamento.
- **R5 · Permissão `billing.manage`** no catálogo (dona, Admin, Faturamento).

## Constitution Check

| Artigo | Como cumpre | Situação |
|---|---|---|
| IV · Fornecedor isolado | Stripe só no adaptador; o core fala com `PaymentProvider` | ✅ |
| V · `authz.can()` | `billing.manage` em `ROUTE_ACCESS` | ✅ |
| V · RLS e auditoria | Tabelas no molde; ledger só inserção; mudanças auditadas | ✅ |
| X · Global | Preços em USD (centavos) e textos nos três idiomas | ✅ |

## Portões

`pnpm validate` · testes de banco (saldo, idempotência, imutabilidade, isolamento) · teste do roteador · testes do adaptador Stripe contra
respostas gravadas · e2e com o provedor simulado (assinar, debitar, bloquear) · verificação com a chave de teste da Stripe (`docs/99` #14).

## Nota de confiança

**6/10**: a confirmação real com a Stripe só é verificada quando a chave de teste estiver no ambiente.
