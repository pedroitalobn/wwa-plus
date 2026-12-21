# Progresso · Spec 097 (Cérebro da empresa, E3-005)

## 2026-12-21 · Sessão de código 19

**Feito**
- T001–T008. Migração 0035 (fontes, trechos, leituras, recibos, curador). O Cérebro usa as mesmas entidades, fatos e ligações do Mapa Vivo;
  o que veio de documento tem origem `document` e um recibo com a frase exata.
- Ler é uma execução comum por parte de até 10 mil caracteres. Ela só enxerga `brain_read` e `brain_write`; citação que não existe no texto
  volta ao modelo e não é gravada.
- Busca sem modelo, a mesma na tela, nos agentes (`brain_search`) e no MCP (`brain_ask`). Agente com Cérebro recebe um mapa curto no pedido.
- Telas `/brain` e `/brain/$id`; o link da página abre a partir da resposta do agente. Cinco ferramentas MCP novas; retirar fonte pelo MCP vira
  pedido para uma pessoa aprovar.
- Leitor de PDF, Word, Excel, PowerPoint, CSV, HTML, Markdown e texto, numa thread com teto de tempo e de memória.

**Verificado**
- O mesmo roteiro (ler, juntar recibos, perguntar, retirar) roda na memória e no Postgres real e dá respostas iguais. Também no banco:
  isolamento, aluguel perdido, três trabalhadores ao mesmo tempo escrevendo uma página só, texto apagado de verdade na retirada.
- e2e `apps/web/e2e/brain.e2e.ts` com API, banco e trabalhador reais: PDF e Markdown, arquivo recusado, repetido, pergunta, página citada,
  agente respondendo com o link, retirada.

**Limites desta fase**
- E3-005 segue `false`: sem chave de modelo (docs/99 #18), quem lê é o modelo de demonstração, que só reconhece linhas como "Cliente: Nome".
  A qualidade das páginas tiradas de um documento comum ainda não foi medida. A tela avisa isso.
- O teste no banco achou dois defeitos da 0035, corrigidos: fatos da mesma leitura saíam fora da ordem do documento, e faltava
  uma permissão ao papel dono das funções (a leitura parava sem gravar).
- Fora: digitalizados (OCR), áudio e vídeo, Curador noturno e sinais dos agentes (E3-006), segundo cérebro pessoal, exportação.
