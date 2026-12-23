# Progresso · Spec 135 (Fila de atenção única, E4-004)

## 2026-12-22 · Sessão de código 22

**Feito**
- T001–T007. A fila é uma projeção (`packages/core/src/attention/`) do que já existe: aprovações, pedidos de assistentes, tarefas travadas,
  mensagens de conversas assumidas, entregas a conferir e propostas do Cérebro e do Mapa. Resolver na origem tira o item de todas as telas.
- A migração 0038 guarda só o "já vi", por pessoa. Pedido de decisão não tem "já vi".
- Web: seção "Esperando você" no inbox, contador no menu e no título da aba, pílula no topo do celular, app instalável.
- API `attention.list` e `attention.seen`; MCP `attention_list`.

**Verificado**
- Mesmo roteiro na memória (`attention.test.ts`) e no Postgres real (`tenancy.db.test.ts`): SC-003 e SC-002.
- e2e `apps/web/e2e/attention.e2e.ts` com API, banco e trabalhador reais, em duas janelas (computador e iPhone emulado): SC-001.

**Limites desta fase**
- E4-004 segue `false`: "aprovar pelo celular" depende da decisão do docs/99 #16 (navegador agora ou app nativo). O teste usou um celular
  emulado, não um aparelho.
- Fora: push, Live Activity, Ilha do desktop (136) e itens de outros workspaces na mesma lista.
- O que travou ou ficou por conferir sai da fila depois de 14 dias e continua no histórico.
