# Progresso · Spec 118 (interface do modo cloud)

## 2026-12-21 · Sessão de código 15

**Feito**
- T001: barra lateral com agentes, estado e conversas recentes; o resto em três grupos; gaveta no celular.
- T002: `/` pergunta o que a pessoa precisa; sem agente, leva à criação. Notas e auditoria em `/workspace`.
- T003: conversa em tela cheia com passos em palavras, aprovação ali mesmo, fila e campo sempre à vista; página de cada agente.
- T004: textos nos três catálogos. T005: e2e com `apps/web/e2e/nav.ts`.

**Verificado**
- Capturas em Roxo e Papel, a 1280 e 390 px, sem rolagem lateral; e2e completo.

**Surpresas**
- Os grupos do menu começam fechados: "este item não aparece" só prova algo com o grupo aberto (`expectNoNav`).
- O e2e achou que tocar no item da tela atual não fechava a gaveta do celular; corrigido.

## 2026-12-22 · Sessão de código 26 (três colunas)

**Feito**
- T006: a conversa e o início ganharam a coluna do agente à direita: estado, arquivos e gasto da conversa, modelo (com a troca ali), apps,
  regras da empresa e instruções. Fecha, lembra a escolha e vira gaveta abaixo de 1280 px.
- T007: a barra da esquerda alterna entre agentes e todas as conversas, por data e com busca.
- T008 e T009: textos nos três catálogos e `workbench.e2e.ts`.

**Verificado**
- Capturas em Roxo e Papel, a 1440, 1100 e 390 px, sem rolagem lateral; `pnpm validate` e e2e completo, menos o de raspagem.

**Surpresas**
- No celular o seletor de modelo espremia o título da conversa; lá a troca fica só nos detalhes.
- O e2e completo achou um defeito antigo: o texto digitado enquanto a mensagem anterior era enviada sumia, no chat e na tela Agentes.
  Corrigido nos dois; o segundo teste de `workbench.e2e.ts` cobre o chat.
