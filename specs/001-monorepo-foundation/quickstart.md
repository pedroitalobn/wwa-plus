# Quickstart: validar a fundação do monorepo (spec 001)

Roteiro para provar, ponta a ponta, que a spec 001 está pronta. Detalhes dos formatos em [contracts/](contracts/) e [data-model.md](data-model.md).

## Pré-requisitos

- Node.js ≥ 22.18 e `corepack enable` (pnpm 10)
- Docker rodando (para banco e mensageria); sem Docker, use `--sem-servicos`
- Para o desktop: uma sessão com interface gráfica

## 1. Instalar e verificar tudo

```bash
./init.sh
```

Esperado: instala pelo lockfile e `pnpm validate` termina verde (lint, tipos, testes, fronteiras, i18n, dependências, links, features).

## 2. Subir o ambiente

```bash
pnpm dev
```

Esperado: Postgres e NATS sobem por containers; a API responde em `http://localhost:4310`; o web abre em `http://localhost:5310`; o desktop
abre a mesma tela (pulado com aviso se não houver interface gráfica). Sem Docker: `pnpm dev --sem-servicos`.

## 3. Conferir o status nas três superfícies

- Web e desktop: a tela mostra nome, versão, ambiente e a saúde do banco e da mensageria, vindos da API.
- CLI:

```bash
pnpm wwa status
pnpm wwa status --json
pnpm wwa status --lang es
```

Esperado: o mesmo status; código de saída 0 com tudo ok, 1 degradado, 2 sem API.

## 4. Idiomas

Trocar o idioma no seletor da tela (ou `--lang` na CLI) entre pt-BR, en e es: todos os textos e o formato de data mudam.

## 5. Provar as checagens (cada uma deve falhar com arquivo, regra e correção)

| Teste | Como | Esperado |
|---|---|---|
| Contrato incompatível | Renomear `version` para `appVersion` só em `packages/contracts/src/system.ts` e rodar `pnpm typecheck` | Erros de tipo na API, no web e na CLI |
| Entrada inválida | `curl -s -X POST localhost:4310/rpc/system/echo -H 'content-type: application/json' -d '{"json":{"message":""}}'` | 400 `BAD_REQUEST` padronizado |
| Fornecedor fora de adapters | Importar `pg` em `packages/core` e rodar `pnpm check:boundaries` | Falha `fornecedor-fora-de-adapters` |
| Interface importa host | Importar `electron` em `apps/web` | Falha `interface-importa-host` |
| Contratos com plataforma | Importar `node:fs` em `packages/contracts` | Falha `contratos-sem-plataforma` |
| Pacote importa app | Importar `apps/api` em `packages/ui` | Falha `pacote-importa-app` |
| Texto fora do catálogo | Escrever `<p>Olá</p>` num componente do web | `pnpm check:i18n` aponta arquivo e linha |
| Chave faltando | Apagar uma chave do catálogo `es` | `pnpm typecheck` e `pnpm check:i18n` apontam |

## 6. Ponta a ponta automatizado

```bash
pnpm e2e
```

Esperado: Playwright sobe a API e o web, abre a tela de status nos três idiomas e confere os dados vindos da API.

## 7. Parar e zerar

```bash
pnpm dev:stop
pnpm dev:reset
```
