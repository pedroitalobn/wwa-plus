# Progresso · Spec 121 (artefatos de tipo, E5-005)

## 2026-12-01 · Sessão de código 11

**Feito**
- T001–T005: migração `0026_artifacts.sql` (artefatos, versões, comentários; `wwa_run_artifact_write`); núcleo `artifacts/` (listar,
  abrir, comentar como execução de revisão do agente, exportar); ferramenta `artifact_write`; frases do simulado para criar e revisar;
  adaptador `providers/documents/office` com PDF (`pdf-lib`, MIT) e PPTX (`pptxgenjs`, MIT) nas cores Papel do design system;
  memória, Postgres e API `artifacts.*`.
- T006: tela "Artefatos" com a lista, as versões, o que mudou marcado, a seleção de um trecho que preenche o comentário, o estado de cada
  comentário ("o agente está ajustando" / "aplicado na versão N") e os botões de exportar do tipo.

**Verificado (como uma pessoa verificaria)**
- Adaptador: PDF válido (inclusive com caractere fora do WinAnsi) e PPTX com a capa e um slide por seção; PDF renderizado e conferido.
- Banco: a apresentação criada pela função, o comentário vira execução e a versão 2 aplica o trecho; RLS por workspace.
- API: relatório criado pelo agente, trecho inexistente recusado, versão 2 com a nota do ajuste e a versão 1 intacta, exportação em PDF e
  PPTX de qualquer versão, documento só em PDF.
- Navegador (`apps/web/e2e/artifacts.e2e.ts`): pedir o relatório, selecionar "3 atrasos" no texto, pedir a troca, ver "Aplicado na versão
  2" com "2 atrasos" marcado como mudança, voltar à v1, baixar o PDF (`%PDF`) e o PPTX (`PK`). Captura conferida.

**Limites desta fase**
- Planilha, painel e página; DOCX; edição à mão; restaurar versão; publicar; artefato vivo; verificações de número e de renderização;
  aba de artefatos na conversa.
