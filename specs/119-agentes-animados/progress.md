# Progresso · Spec 119 (agentes animados, E5-008)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: pacote `@wwa/agents-render` escrito a partir das regras do design system (o skill traz as regras do `botD`, não o código):
  18 formas por área como funções de distância (pontos por direções de Fibonacci, bisseção até a superfície, normal pelo gradiente,
  base plana a 62% do raio), rampa OKLCH por área, losangos altos com luz difusa e especular, visor e olhos de LED 7×7 com as 12
  expressões; `agentState` liga a execução real à expressão (doc 30 §2), com a aprovação pedida valendo mais que o trabalho.
- T002: migração `0020_agent_area.sql` (`agents.area`, 18 valores, padrão Atendimento); contrato, núcleo, memória, Postgres e Galeria
  (o agente replicado herda a área do item).
- T003: `AgentAvatar` no web (canvas com quadro estático em movimento reduzido, pausa fora da tela, rótulo com nome e estado) e a faixa
  "Seu time agora" na tela de agentes, com a área no formulário de criar; acima de 12 agentes, "Ver todos".

**Verificado (como uma pessoa verificaria)**
- Pacote: 18 formas e 18 cores distintas, 12 glifos distintos, tabela estado → expressão; folha de prévia renderizada no navegador com
  todas as formas e expressões.
- Banco e API: área padrão, área escolhida, valor inválido recusado; Galeria herda a área.
- Navegador (`apps/web/e2e/avatars.e2e.ts`): agente de Finanças em "Em pausa"; pedir passos e ver "Trabalhando"; pedir um e-mail e ver
  a expressão ir para "Aguardando você" (Atento) com o canvas desenhado; aprovar e ver "Precisa conferir" (sem critério); com critério
  cumprido, "Entregou" (Feliz). Com movimento reduzido o canvas não muda entre quadros.

**Limites desta fase**
- Inspirado, Grato e Uau existem no pacote mas ainda não têm fonte de estado (ledger, elogio, metas).
- OffscreenCanvas em worker, WebGL para cenas grandes e a versão mobile (Skia, depende do `docs/99` #16) ficam para depois.
