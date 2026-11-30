# Data model: Fundação do monorepo (spec 001)

Não há dados de negócio nesta spec (tenancy e produto vêm nas specs 002+). As entidades abaixo são as estruturas que a fundação define.

## SystemStatus (contrato `system.status`)

| Campo | Tipo | Regra |
|---|---|---|
| `name` | string | Sempre `"wwa-plus"` |
| `version` | string | Versão do pacote da API (semver) |
| `environment` | `"development" \| "test" \| "production"` | Vem da configuração |
| `checkedAt` | string (ISO 8601 com fuso) | Momento da verificação |
| `dependencies` | lista de `DependencyHealth` | Sempre `database` e `messaging`, nessa ordem |
| `overall` | `"ok" \| "degraded" \| "down"` | `ok` se todas ok; `down` se todas indisponíveis; senão `degraded` |

### DependencyHealth

| Campo | Tipo | Regra |
|---|---|---|
| `kind` | `"database" \| "messaging"` | Nome neutro, nunca o fornecedor (art. IV) |
| `state` | `"ok" \| "unavailable"` | `unavailable` em erro ou após o tempo limite (2 s) |
| `latencyMs` | número inteiro ≥ 0, opcional | Presente quando `ok` |

Transições: cada pedido de status verifica de novo (sem cache nesta spec).

## AppManifest e PackageManifest (FR-002)

Cada app e pacote declara no `package.json`:

| Campo | Onde | Regra |
|---|---|---|
| `name` | `package.json` | `@wwa/<nome>` |
| `description` | `package.json` | Propósito em uma linha |
| `wwa.owner` | `package.json` | `nucleo-plataforma`, `frente-desktop`, `frente-web`, `frente-cloud` ou `frente-mobile` |
| `wwa.kind` | `package.json` | `app` ou `package` |

O verificador `check-manifests` recusa app ou pacote sem esses campos.

## BoundaryRule (FR-008 a FR-011)

| Campo | Descrição |
|---|---|
| `id` | Identificador estável (ex.: `fornecedor-fora-de-adapters`) |
| `from` | Arquivos aos quais a regra se aplica |
| `forbidden` | Imports proibidos (pacote, caminho ou padrão) |
| `message` | O que está errado |
| `fix` | Como corrigir (sempre presente, FR-031) |

## MessageCatalog (FR-023, FR-024)

- Um objeto por idioma (`pt-BR`, `en`, `es`); chaves em pontos (`status.titulo`); valores com `{variavel}` e plural no formato
  `{ one, other }`.
- O tipo do catálogo `pt-BR` é a referência: as outras línguas precisam ter as mesmas chaves (erro de tipo e verificador).
- Em execução, chave ausente cai no `pt-BR`.

## DesktopBridge (FR-022)

| Método | Retorno | Observação |
|---|---|---|
| `getRuntimeInfo()` | `{ platform, appVersion, locale }` | Única capacidade do host exposta nesta spec |

Definida em `packages/contracts` (só tipos e esquema Zod), implementada no `preload` e consumida pela interface.
