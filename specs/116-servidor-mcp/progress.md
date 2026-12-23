# Progresso · Spec 116 (servidor MCP do WWA+, E2-006)

## 2026-12-21 · Sessão de código 18

**Feito**
- T001–T010: `/mcp` (Streamable HTTP sem sessão), autorização própria (registro dinâmico, PKCE, metadados, renovação com revogação por
  reuso, código de 8 letras para o terminal) e chave de API. 31 ferramentas em 8 conjuntos; as que espelham a tela chamam o mesmo
  procedimento, com o esquema e a permissão dele.
- Ação que dá trabalho ou não tem volta vira pedido na Inbox, em frase; roda uma vez, só depois de uma pessoa com a permissão aprovar.
- Parada de emergência de um agente ou de todos, na tela e pelo cliente: cancela o que roda e segura fila e rotinas (migração 0034).
- Telas `/authorize` e `/pair`, "Conectar um assistente" em Desenvolvedores, pedidos na Inbox, parar e retomar; `wwa mcp`, `wwa mcp login`
  e `wwa mcp logout`. Quem abre o pedido sem sessão entra e volta para ele.
- O app não abre mais dentro de outro site (`frame-ancestors`), menos o mini app publicado: evita clique roubado no "Permitir acesso".

**Verificado**
- Um teste chama toda ferramenta de `tools/list` pelo endereço de verdade; outro garante que nenhuma alcança aprovação, credencial,
  pagamento, acesso ou as próprias conexões.
- Banco: código de uso único, dois resgates e três decisões ao mesmo tempo, reuso da renovação, isolamento, agente parado na fila.
- e2e (`apps/web/e2e/mcp-server.e2e.ts`) com um cliente do SDK oficial, API, banco e trabalhador de verdade: conexão aprovada no navegador,
  tarefa, pedido aprovado e recusado, parada no meio do trabalho, revogação, e o mesmo pelo terminal com stdio.

**Limites desta fase**
- E2-006 segue `false`: a tarefa do teste usa o modelo simulado (docs/99 #18). Também não foi ligado ao Claude nem ao ChatGPT publicados,
  porque eles precisam do WWA+ num endereço público com esta versão.
- Ficam para depois: subdomínio `mcp.<marca>`, resources e prompts, começar uma conexão de app pelo cliente, constituição, artefatos e
  recibo assinado das ações pedidas por MCP (hoje elas ficam na auditoria com a origem `mcp` e a conexão).
- Os limites de chamadas são por processo da API; com mais de uma réplica, cada uma conta o seu.
