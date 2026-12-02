# Progresso · Spec 137 (Galeria, E5-003)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001: migração `0018_gallery.sql`: catálogo da plataforma (`gallery_items`, `gallery_versions`) com quatro agentes oficiais (Atendimento,
  Comercial, Finanças, RH), textos nos três idiomas, versões com estado de revisão, impressão SHA-256 calculada pelo banco, pacote imutável
  depois de publicado e execuções gravadas; `gallery_installations` por workspace (molde de `notes`).
- T002–T004: core `gallery/` (procurar por área e texto, só versão aprovada e a mais recente, detalhe com as versões, replicar criando o
  agente e o recibo com as ferramentas e o preço de desfazer, auditado), memória, Postgres e API `gallery.*`.
- T005: tela "Galeria" com filtro por área e busca, cartões com a versão revisada, "Experimentar" (execuções gravadas) e "Replicar" com o
  recibo.

**Verificado (como uma pessoa verificaria)**
- Core, banco e API: filtro, versão pendente e recusada fora da vitrine e recusadas ao instalar, pacote imutável (nem o dono do banco
  altera), catálogo só leitura para a aplicação, recibo com RLS.
- Navegador (`apps/web/e2e/gallery.e2e.ts`): filtrar por área, ver as execuções gravadas sem instalar nada, replicar e ver o recibo
  (versão, impressão, ferramentas) e o agente novo em "Agentes".

**Limites desta fase**
- Só a aba Agentes; Times, Skills, Apps, Conexões, Workflows e Conduta, perguntas de setup, atualizar com "manter a minha ou trocar",
  páginas públicas e filtros por setor e país ficam para depois.
