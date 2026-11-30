# 37 · Ajustes e telas de gestão

O OpenBot organiza os ajustes por **servidor** (um computador com agentes). O WWA+ organiza pela **hierarquia multi-tenant** (pessoa,
workspace, organização, Enterprise) e mostra a cada pessoa só as seções que as permissões dela liberam (doc 06 F2). Este documento define
a estrutura de Ajustes e as telas de gestão que faltavam no plano, levantadas na comparação com o OpenBot (só ideias, doc [05](05-referencias-open-source.md)).

## Estrutura de Ajustes

| Seção | Itens |
|---|---|
| **Pessoal** | Minha conta, idioma e fuso · Meu Assistente pessoal · Notificações, Ilha e modo foco (doc 35) · Minhas conexões e meu cofre · Feito para mim (doc 34) |
| **Workspace** | Agentes · **Padrões dos agentes** · Memória · Agenda · Canais (doc 13) · Conexões (doc 33) · Perfis de navegador · Sites e publicações (doc 31) |
| **Organização** | Membros, pessoas e agentes (doc 34) · Times e departamentos · Funções e permissões · Constituição e Laboratório de conduta (doc 18) · Cofre da organização · Auditoria · Armazenamento · Hosts e ambientes, com tela remota · **Importar e exportar** |
| **Enterprise** | Organizações · Políticas que valem para todas · SSO e SCIM · Residência de dados |
| **Cobrança** | Plano, créditos de plataforma, **uso de modelos**, faturas |
| **Desenvolvedores** | Chaves de API, servidor MCP (doc 29), webhooks, sandbox (doc 06 F5) |
| **Recursos em teste** | Recursos beta ligados por organização |

Cada tela de Ajustes tem equivalente na API e no MCP do WWA+ e passa pelos mesmos portões.

## Telas que faltavam

### Padrões dos agentes
Os valores que todo agente novo do workspace segue, a menos que seja alterado nele: time de modelos (doc 22), harness e local (doc 12),
autonomia inicial, tom e idioma, expediente, orçamento, conexões sugeridas. Agentes "no padrão" acompanham as mudanças; os que foram
alterados mostram o que difere.

### Memória
Ver, buscar, adicionar, corrigir e apagar o que cada agente guardou, por agente, por time e por contato (com o tipo de memória escolhido, doc 24).
O "esquecer" do titular (LGPD/GDPR) apaga em todas as memórias; edição por pessoas fica registrada.

### Agenda dos agentes
Um calendário com todas as rotinas e escutas, por agente, time e departamento: próximas execuções, histórico com uma **nota de cada
execução** e o "concluído quando" (doc 28), pausar, rodar agora e editar em linguagem natural ("toda segunda às 8h"). Ao mudar o fuso do
workspace, a agenda pergunta se as rotinas acompanham o novo fuso.
- **Políticas de rotina**: o que fazer com execuções perdidas (rodar uma vez ao voltar, pular ou rodar todas) e com conta de modelo no limite
  (esperar, usar o modelo reserva ou avisar); rotinas que não acharam novidade **ficam caladas** e só registram a execução.
- **Feed de calendário (ICS)** para ver as rotinas no Google Calendar ou no Outlook.

### Uso de modelos
O custo de modelo é pago pelo cliente direto ao provedor (ADR 074), então o WWA+ mostra quanto está sendo gasto, **separado dos créditos de
plataforma**: tokens e custo estimado por provedor, modelo, agente, time e pessoa, por dia e por semana; o modelo que de fato respondeu (doc 22);
alertas e teto de gasto por agente e por time. Valores de API aparecem claramente como **estimativa**, convertidos para a moeda do workspace.

Inclui também **uso e custo por skill** (quantas vezes foi carregada, tokens), que alimenta o Curador e o diagnóstico de skills que pesam
e não ajudam (doc 24).

### Biblioteca de arquivos e armazenamento
Todos os arquivos e artefatos que a pessoa pode ver, num lugar só: busca, mosaico, grade e lista, recentes, favoritos, pastas, por agente e
por time, e os arquivos de agentes desligados (a exclusão é lógica). A tela de **armazenamento** mostra o espaço usado por organização,
workspace e agente, com o limite do plano.

### Cofre ampliado e perfis de navegador
- O cofre guarda, além de chaves e tokens, **logins de sites**, **dados de contato** e **cartões**, escolhendo quais agentes podem usar cada
  item; o agente nunca vê o valor: o runtime preenche direto no navegador (doc 03 P6). Pagar com cartão é sempre ação **sem desfazer**,
  com aprovação.
- **Códigos 2FA (TOTP)** guardados no cofre para o agente preencher sem ver, e conectores com os gerenciadores de senha que a empresa já usa
  (1Password, Bitwarden e afins), reduzindo os momentos em que o agente precisa que alguém assuma o navegador.
- Importar itens do cofre por planilha (CSV) e um cartão seguro para o agente pedir um item que falta.
- Cada agente pode ter um **perfil de navegador** próprio, com os sites em que está logado; trocar de perfil avisa que os logins ficam no
  perfil antigo.

### Importar de outras plataformas
Um assistente de importação traz agentes, skills e instruções de outros produtos (OpenBot, OpenClaw, Claude Code e Codex com `AGENTS.md` e
skills; depois n8n e CrewAI), traduz para o formato do WWA+ (perfil de membro, skills, rotinas, conexões necessárias) e mostra o que não
pôde trazer. Credenciais nunca vêm no pacote: as conexões são refeitas pelo fluxo normal.

### Exportar e importar a organização
Um pacote com agentes, skills, workflows, Cérebro, constituição, apps e arquivos para levar da WWA+ Cloud para o self-host, de volta, ou para
backup. Credenciais e segredos nunca saem; histórico e auditoria vão junto quando o admin escolhe. Também dá para **copiar a configuração
entre workspaces** (agentes, workflows, constituição) e promover do ambiente de teste para produção (doc 06 F5).

### Tela remota de ambientes
Ver e assumir a tela de um ambiente da WWA+ Cloud ou de um host (doc 12), por exemplo para concluir um passo que o agente não consegue,
com permissão própria, registro na auditoria e aviso para quem mais estiver vendo.

### Recursos em teste
Recursos novos chegam primeiro como **beta opcional por organização**, com aviso claro do que pode mudar; o admin liga e desliga.

## Ajustes de nome no plano

- A spec 078, "Biblioteca do time", passa a se chamar **Acervo do time** (agentes, skills, Runs e constituições compartilhados), para não
  confundir com a Biblioteca de arquivos.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 141 | **Agenda dos agentes** | MVP (E6) |
| 142 | **Uso de modelos** (por provedor, modelo, agente, time e pessoa; estimativa; alertas e tetos) | MVP (E2 base · E6 painel) |
| 143 | **Biblioteca de arquivos e armazenamento** | MVP (E6) |
| 144 | **Importar de outras plataformas** | v0.2 |
| 145 | **Exportar e importar a organização** (nuvem ↔ self-host, backup) | v1 |
| 146 | **Cofre ampliado e perfis de navegador por agente** | v0.2 |
| 147 | **Estrutura de Ajustes** (seções por hierarquia, padrões dos agentes, tela de memória, tela remota de ambientes, recursos em teste) | MVP (E6) · v0.2 (tela remota) |
