# Progresso da spec 007 · API pública (fase E2-004)

## Feito (T001–T008)
- Chaves de API presas a workspace e ambiente (`wwa_test_…` é o sandbox), com escopo intersectado no `authorize` a cada pedido; só o
  SHA-256 do segredo no banco; busca pelo hash por função do papel `wwa_owner` que só devolve chave ativa de quem ainda é membro.
- REST em `/v1` gerado do mesmo contrato (`@orpc/openapi`, MIT): `GET /v1/me`, anotações e auditoria; documento em `/v1/openapi.json`;
  `WWA-Version` por data; `Idempotency-Key` em escritas (repetida devolve a resposta guardada com `Idempotent-Replayed`, corpo diferente
  `409`, falha 5xx desfaz o registro).
- Webhooks assinados: endpoints por workspace e ambiente com segredo no cofre (mostrado uma vez), eventos `note.created/updated/deleted`
  entrando na fila na **mesma transação** da mudança, despachante na API com `WWA-Signature: t=…,v1=HMAC-SHA256`, novas tentativas com
  espera crescente (1 min a 12 h, desiste em 6), reenvio manual, guarda de destino interno **na resolução de nome da conexão** e sem
  seguir redirecionamento.
- Tela "API" (Desenvolvedores): chaves e webhooks com as entregas.

## Verificação
| E2-004 · passo | Resultado |
|---|---|
| Criar uma chave wwa_test com escopo de leitura | ✅ e2e pela tela (segredo mostrado uma vez) |
| Chamar a API e ver erro de permissão numa escrita | ✅ e2e e teste da API: leitura 200, escrita 403 (o 403 some sem a interseção do escopo) |
| Repetir uma escrita com a mesma Idempotency-Key e ver um só efeito | ✅ e2e (uma anotação, `Idempotent-Replayed`), testes da API e do banco (nova, repetida, em andamento, conflito) |

Também: webhook chega a um receptor local no e2e com assinatura que confere; o envio recusa destino interno em produção antes de
conectar (o teste pegou um socket reaproveitado pulando a guarda, corrigido com conexão nova por entrega); chave revogada ou de quem saiu
da organização dá 401; a chave nunca alcança outro workspace ou ambiente.

## Falta (fases seguintes)
- OAuth para apps de parceiros, rate limit por plano e por chave, erros no formato RFC 9457, SDK Python, mais eventos de webhook (agentes,
  conversas) quando existirem, simuladores de canal.
