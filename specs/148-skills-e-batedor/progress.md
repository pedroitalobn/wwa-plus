# Progresso · Specs 148 e 149 (skills e Batedor, E5-004)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001–T005: migração `0025_skills.sql`; a pega da execução (a partir da versão da 0015, com o histórico da conversa) junta as skills
  ativas às instruções do agente; núcleo `skills/` com a leitura do `SKILL.md`, licença compatível, varredura de segurança, custo de
  contexto, link do GitHub para o arquivo cru, importar por link (sem duplicar) e por arquivo, ativar e desativar, busca única (empresa,
  Galeria, mercado) e o Batedor sob demanda; adaptador `providers/skills/registry` com a guarda de destino interno, agora em
  `adapters/src/shared` e usada também pelo gateway MCP; registro de teste; memória, Postgres e API.
- T006: tela "Skills" com a busca única, adicionar por link ou arquivo, o cartão (origem e autor, licença, selo, segurança, custo de
  contexto, ferramentas com o preço de desfazer, agentes em que está ativa), ativar e o Batedor.
- `docs/99` #19: quais fontes o Batedor usa em produção e o token do GitHub (não bloqueia o v0).

**Verificado (como uma pessoa verificaria)**
- Núcleo: frontmatter, licenças, injeção de prompt e comando perigoso, conversão e o link do GitHub.
- Adaptador: busca no registro de teste, baixa o `SKILL.md`, 404 vira erro; em produção recusa destino interno.
- Banco: a skill ativa aparece na resposta "Quais skills você tem?" e some ao desativar (a pega da execução de verdade).
- API: cartão completo, mesmo link não duplica, arquivo sem licença bloqueado, ativar o bloqueado recusado, Batedor com candidato e
  bloqueado por injeção, adicionar o candidato o torna pronto, membro não adiciona.
- Navegador (`apps/web/e2e/skills.e2e.ts`): do link à skill ativa no agente em menos de 30 segundos, com o cartão (Apache-2.0 compatível,
  custo de contexto, send_email sem desfazer, crédito ao autor, "Não verificada"); o agente responde "Tenho estas skills: Emitir boleto.";
  o Batedor traz "Emitir NF-e de serviço" como "Descoberto pelo Batedor · Não verificada", "NF-e turbo" bloqueada por injeção e "NF-e
  rápida" sem licença; a busca separa empresa e mercado. Captura conferida (e a duplicação de importação corrigida a partir dela).

**Limites desta fase**
- Pedir no chat, skills na Galeria, procedimento em PDF ou DOCX, experimentar antes de ativar, política da organização para não
  verificados, testes do Laboratório, curadoria contínua e as fontes reais do mercado (`docs/99` #19) ficam para depois.
