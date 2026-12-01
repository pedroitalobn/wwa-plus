# Feature Specification: API pública com sandbox, chaves com escopo e idempotência (fase E2-004)

**Feature Branch**: `007-api-publica` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E2-004; doc 06 §F5. Fora desta fase: webhooks de saída assinados com catálogo e reenvio (próxima fase da spec, quando
houver eventos de agentes), OAuth para apps de parceiros, rate limit por plano, erros RFC 9457, SDK Python.

## Contexto

Tudo que a interface faz precisa poder ser feito por código. A API pública é REST em `/v1`, descrita em OpenAPI, gerada dos mesmos
contratos dos apps. Quem integra usa **chaves de API** presas a um workspace e a um ambiente: `wwa_test_…` mexe só no ambiente de teste
(o sandbox), `wwa_live_…` no de produção. Cada chave tem **escopo**: um subconjunto das permissões de quem a criou.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chave de teste só de leitura (Priority: P1)

Quem gere chaves cria uma `wwa_test` com escopo de leitura de anotações, copia o segredo (mostrado uma vez só) e chama a API.

**Acceptance Scenarios**:

1. **Given** a chave de leitura, **When** lista as anotações, **Then** recebe as do ambiente de teste do workspace da chave.
2. **When** tenta criar uma anotação, **Then** recebe `FORBIDDEN` e nada é criado.
3. **Given** a chave revogada ou de quem saiu da organização, **Then** `UNAUTHORIZED`.
4. A chave nunca alcança outro workspace ou o ambiente live, mesmo mandando cabeçalhos de seleção.

### User Story 2 - Idempotência (Priority: P1)

Uma escrita repetida com a mesma `Idempotency-Key` tem um só efeito e devolve a mesma resposta; com corpo diferente, `409`.

### User Story 3 - Versão por data (Priority: P2)

O cabeçalho `WWA-Version` escolhe a versão (hoje só `2026-12-01`); ausente vale a atual; desconhecida dá `400`. A resposta diz a versão.

### Edge Cases

- O segredo é guardado só como hash; a tela mostra o prefixo para reconhecer a chave.
- Escopo nunca passa do que a pessoa pode: se ela perder uma permissão, a chave perde junto (interseção a cada pedido).
- Duas escritas simultâneas com a mesma chave de idempotência: a segunda recebe `409` (em andamento) até a primeira terminar.

## Requirements *(mandatory)*

- **FR-001**: Chaves por workspace e ambiente, com nome, escopo (permissões do catálogo), prefixo visível, hash do segredo, criador,
  último uso e revogação. Criar, listar e revogar exige `api_keys.manage` (dona, Admin, Builder).
- **FR-002**: Pedido com `Authorization: Bearer wwa_…` age como quem criou a chave, preso ao workspace e ao ambiente dela, com as
  permissões = permissões da pessoa ∩ escopo da chave, decidido por `authz.can()`.
- **FR-003**: REST em `/v1` (anotações e auditoria nesta fase, `GET /v1/me`) e o documento OpenAPI em `/v1/openapi.json`.
- **FR-004**: `Idempotency-Key` em toda escrita da `/v1`: mesma chave e mesmo corpo devolvem a resposta guardada; corpo diferente dá
  `409`; guardado por 24 h.
- **FR-005**: `WWA-Version` por data.
- **FR-006**: Tela "Chaves de API" e auditoria de criação e revogação.

## Success Criteria *(mandatory)*

- **SC-001**: Os três passos da E2-004 no navegador e por HTTP (e2e).
- **SC-002**: Nenhum pedido com chave alcança dado fora do workspace e ambiente dela (teste de banco e API).
