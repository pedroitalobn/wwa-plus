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
