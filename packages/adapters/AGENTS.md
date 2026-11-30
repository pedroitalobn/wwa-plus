# packages/adapters

Implementações das portas do `packages/core` para fornecedores reais. Vale além do `AGENTS.md` da raiz.

## Estrutura
- `src/providers/<família>/<id>/`: um provedor por pasta (ex.: `database/postgres`, `messaging/nats`), com `index.ts` e teste.
- `src/shared/`: o que mais de um provedor usa. Nunca importe um provedor a partir de outro.
- `src/index.ts`: exporta as fábricas (`createPostgresHealth`, `createNatsHealth`).

## Regras (checadas por `pnpm check:boundaries`)
- Pacote de fornecedor (driver, SDK) só dentro da pasta do provedor. Fora dela: `fornecedor-fora-de-adapters`.
- Fornecedor novo: adicione o pacote em `VENDOR_PACKAGES` (`tools/harness/src/boundaries.ts`) no mesmo PR.
- O provedor implementa a porta do core e devolve erros como falha da porta; nada de tipos do fornecedor saindo do provedor.

## Testes
- Conformidade offline: servidor indisponível ou falso, sem rede nem Docker (`*.test.ts` na pasta do provedor).
- Teste contra o serviço real fica no CI com containers ou na máquina de desenvolvimento.

## Como adicionar um provedor
1. Porta em `packages/core` (se ainda não existe).
2. Pasta `src/providers/<família>/<id>/` com `index.ts` e teste de conformidade.
3. Exportar em `src/index.ts` e ligar no app (`apps/api/src/main.ts`).
