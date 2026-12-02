# Implementation Plan: Agentes animados (E5-008)

**Branch**: `119-agentes-animados` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Pacote novo `packages/agents-render` (TypeScript puro, Canvas 2D): geometria por norma de direção (`p = d / N(d)`, normal = gradiente de N),
cor pela rampa OKLCH da área, losangos altos como pontos, visor e olhos de LED. `expressionOf` mapeia execução → expressão. Migração
`0020_agent_area.sql` adiciona `agents.area`; contrato, core, memória, Postgres e Galeria passam a área. No web, `AgentAvatar` (canvas com
`requestAnimationFrame`, `IntersectionObserver` para pausar fora da tela e um quadro só em `prefers-reduced-motion`) e a faixa "Seu time
agora" na tela de agentes.

## Decisões (research)
- **R1 · Renderer reescrito a partir da especificação do design system.** O skill de design traz as regras do `botD` (pontos, luz, visor,
  LED, rampa) e não o código; o pacote implementa essas regras com código próprio.
- **R2 · Forma = norma homogênea.** Uma função `N(p)` por forma (L1 para o Cristal, prisma hexagonal, polígono 2D extrudado para as formas
  de frente); amostragem por direções de Fibonacci e normal pelo gradiente numérico. Pontos calculados uma vez por forma e densidade.
- **R3 · Estado vem da última execução do agente** (lista de execuções que a tela já consulta a cada segundo), sem rota nova.
- **R4 · Inspirado, Grato e Uau** existem no pacote mas ainda não têm fonte de estado (ledger, elogio, metas): ficam para as specs que
  criarem essas fontes.

## Portões
`pnpm validate` · testes do pacote (formas, cores, glifos, mapeamento) · banco (área, Galeria) · API · e2e (Trabalhando → Aguardando você).
