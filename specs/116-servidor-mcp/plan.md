# Implementation Plan: Servidor MCP do WWA+ (E2-006)

**Branch**: `116-servidor-mcp` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

## Summary
Núcleo em `packages/core/src/clients/` (autorização, tokens, pedidos, emergência, guarda); protocolo em
`packages/adapters/src/providers/mcp/server/` com o SDK oficial; catálogo de ferramentas, OAuth e `/mcp` em `apps/api/src/`; contratos
`clients.*` e `emergency.*`; telas `/authorize`, `/pair` e o cartão em Desenvolvedores; `wwa mcp` na CLI.

## Decisões (research)
- **R1 · Servidor OAuth próprio e pequeno.** O consentimento escolhe workspace, ambiente, nível e conjuntos, que não cabem no `scope` de um
  plugin; as rotas são poucas e o estado fica no nosso banco, com RLS. Só cliente público com PKCE; quem pede segredo recebe `none`.
- **R2 · A ferramenta chama o procedimento da tela** dentro do mesmo processo, com a identidade da conexão. Permissão, validação, auditoria e
  resposta são as da rota; não há segunda regra para manter.
- **R3 · Identidade confiável por referência.** A conexão entra por um `WeakMap` do objeto `Headers` criado no servidor; nenhum cabeçalho de
  fora consegue se passar por ela.
- **R4 · Sem sessão no servidor.** Cada POST responde JSON; qualquer instância atende. Notificações do servidor ficam para depois.
- **R5 · Preço de desfazer por ferramenta** (`read`, `one_click`, `cleanup`, `none`), declarado no catálogo. `none` sempre vira pedido.
- **R6 · Pedido executa com a identidade da conexão**, conferida de novo na hora; quem decide também precisa da permissão da ferramenta. A
  decisão muda o estado de forma atômica antes de rodar: no pior caso (queda no meio) fica "aprovado, sem confirmação", nunca roda duas vezes.
- **R7 · Nomes em inglês** (ADR 101), diferente dos exemplos do doc 29; as descrições vão no idioma escolhido na conexão.
- **R8 · Mesma origem do app** (`/mcp`), sem subdomínio nesta fase: nada a configurar além do domínio que já existe.
- **R9 · Parada por agente** (`paused_at`): a fila e as rotinas pulam o agente parado; parar todos marca os que existem na hora.

## Constitution Check
RLS e auditoria na mesma transação; permissão pela interseção conexão ∩ pessoa; o MCP não aprova; fornecedor só no adaptador.

## Portões
`pnpm validate` · núcleo · banco com Postgres real · toda ferramenta pelo endereço · ponta a ponta com o SDK do MCP e o navegador.
