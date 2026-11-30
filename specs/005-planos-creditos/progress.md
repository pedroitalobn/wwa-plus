# Progresso da spec 005 · Planos, cobrança e créditos (fase E2-001)

## Feito (T001–T007)
- `docs/99` #13 e #14 resolvidas: catálogo Free/Pro/Business aceito; Stripe para USD.
- Migração `0006_billing.sql`: `plans` (catálogo semeado), `billing_accounts` (uma por organização, titular membro, ciclo, ids no provedor),
  `credit_ledger` (só inserção, idempotente por referência, ordem por `seq`). Contas de organizações novas nascem na primeira leitura.
- Core `billing/`: saldo do ciclo, renovação do Free a cada 30 dias (expira o saldo, concede o novo), assinatura e confirmação pela porta
  `PaymentProvider`, avisos do provedor (renovação e cancelamento), permissão `billing.manage` (dona, Admin, Faturamento).
- Raspar debita 1 crédito antes de rodar (devolve se falhar); sem saldo, `CREDITS_EXHAUSTED` (402) sem lançamento.
- Adaptadores: Stripe por REST (Checkout em modo assinatura com preço em linha em USD, consulta do checkout no retorno, webhook com
  `Stripe-Signature` conferida) e simulado (só fora de produção, com página de pagamento no próprio app).
- API `billing.get`, `billing.checkout`, `billing.confirm`, `dev.payCheckout`, rota `POST /api/billing/webhook/stripe`; tela "Cobrança".

## Verificação
| E2-001 · passo | Resultado |
|---|---|
| Assinar um plano pago em ambiente de teste | ⏳ com o provedor **simulado**: e2e no navegador (desistir não muda nada; pagar volta com o plano, os créditos e a titular). Com a **Stripe em modo de teste**: falta a chave (T008) |
| Ver o ledger debitar ao usar um recurso de plataforma | ✅ banco, API e core (raspar lança `consume -1`; falha devolve); no CI o e2e da raspagem confere o lançamento na tela |
| Ver o limite do Free bloquear além da franquia | ✅ API: 100 raspagens passam, a 101ª recebe `CREDITS_EXHAUSTED` e nada é lançado; banco: débitos simultâneos disputando o último crédito ficam em fila (o teste falha sem o lock da conta) |

Também: retorno do checkout e aviso da primeira fatura não concedem duas vezes; aviso com assinatura errada ou velho é recusado; ledger
imutável para a aplicação; outra organização não lê a cobrança; sem `billing.manage` a API recusa antes de olhar o provedor.

## Como ligar a Stripe
- `WWA_PAYMENTS=stripe`, `WWA_STRIPE_SECRET_KEY` (`sk_test_…`) e `WWA_STRIPE_WEBHOOK_SECRET` (`whsec_…`, do endpoint
  `https://<domínio>/api/billing/webhook/stripe`, eventos `invoice.paid` e `customer.subscription.deleted`).
- Na nuvem do Claude Code, a chave pode ficar como segredo de rede do ambiente (host `api.stripe.com`, cabeçalho `Authorization: Bearer`);
  aí `WWA_STRIPE_SECRET_KEY` recebe qualquer valor, porque o proxy troca pelo real.

## Falta
- **T008**: verificar com a Stripe em modo de teste. Depende da chave de teste no ambiente; o checkout da Stripe no navegador também
  precisa dos hosts dela (`checkout.stripe.com`, `js.stripe.com`, `m.stripe.network`, `api.stripe.com`) liberados para o e2e.
- Fora desta fase: conta consolidada na Enterprise, orçamentos em cascata, recargas, cupons, PIX e boleto, notas fiscais, multimoeda,
  limites de assentos e organizações aplicados (hoje só exibidos).
