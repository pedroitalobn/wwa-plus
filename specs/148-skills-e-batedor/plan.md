# Implementation Plan: Skills e Batedor (E5-004)

**Branch**: `148-skills-e-batedor` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0025` (skills, skills por agente e a pega da execução que junta as skills ativas às instruções, a partir da versão da 0015).
Núcleo `skills/`: leitura do `SKILL.md` (frontmatter `name`, `description`, `license`, `author`, `allowed-tools`, `permissions`),
licença compatível, varredura de segurança, custo de contexto, link do GitHub para o arquivo cru, importar por link e por arquivo, ativar,
busca única e o Batedor. Adaptador `providers/skills/registry` com a guarda de destino interno movida para `adapters/src/shared` (agora
usada pelo MCP e pelas skills) e um registro de teste. API, tela e a frase "Quais skills você tem?" no simulado.

## Decisões (research)
- **R1 · Skill entra nas instruções na pega da execução**, como uma seção `## Skill: <nome>`; desativar ou apagar tira na próxima
  execução. Sem copiar texto para o agente: a skill continua sendo uma só.
- **R2 · Bloqueio por licença e segurança**: só MIT, Apache-2.0, BSD, ISC, 0BSD, Unlicense, CC0 e CC-BY ativam; injeção de prompt,
  comando perigoso ou envio de segredo bloqueiam.
- **R3 · Batedor como programa sob demanda**, não agente com modelo: buscar, baixar, conferir e converter não precisam de modelo; os
  registros vêm de configuração. Quando as fontes de produção forem decididas (`docs/99` #19), entram como mais registros.
- **R4 · Mesmo link não duplica**: importar de novo devolve a skill que existe; o Batedor não traz de novo o que já é candidato.

## Portões
`pnpm validate` · núcleo (leitura, licença, segurança, link do GitHub) · adaptador (registro de teste, guarda em produção) · banco (skill
na pega) · API · e2e.
