# Contrato `system.status`

Definido uma única vez em `packages/contracts/src/system.ts` (oRPC + Zod). Formato dos dados: [data-model.md](../data-model.md#systemstatus-contrato-systemstatus).

| Item | Valor |
|---|---|
| Procedimento | `system.status` (sem entrada) |
| Transporte | oRPC sobre HTTP em `POST /rpc/system/status` (cliente gerado pelo contrato) |
| Saída | `SystemStatus` validado pelo servidor antes de responder |
| Erros | Formato padronizado do oRPC: `{ code, status, message, data? }`; entrada inválida → `BAD_REQUEST` (400) sem chegar ao handler |
| Tempo limite das checagens | 2 s por dependência; dependência lenta vira `unavailable` |

Consumidores: `apps/web` (tela de status), `apps/desktop` (a mesma SPA), `apps/cli` (`wwa status`). Nenhum redeclara o formato (FR-006).

Contrato de exemplo com entrada, para provar a validação (FR-005): `system.echo` recebe `{ message: string (1..200) }` e devolve
`{ message, receivedAt }`. Entrada fora do esquema recebe `BAD_REQUEST`.
