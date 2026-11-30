# Contrato da CLI `wwa`

| Comando | Opções | Saída | Código de saída |
|---|---|---|---|
| `wwa status` | `--json`, `--api <url>` (padrão `http://localhost:4310`), `--lang <pt-BR\|en\|es>` | Texto traduzido com nome, versão, ambiente e saúde de cada dependência; com `--json`, o `SystemStatus` do contrato | 0 se `ok`; 1 se `degraded` ou `down`; 2 se a API não responde (mensagem com a causa e a solução) |
| `wwa --help` (ou sem comando) | — | Ajuda traduzida | 0 |
| Comando desconhecido | — | Mensagem traduzida indicando `wwa --help` | 64 |

Idioma: `--lang`, senão `LANG` do sistema, senão pt-BR.
