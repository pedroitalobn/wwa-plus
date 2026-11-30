# 31 · Artefatos e mini apps: os agentes entregam coisas prontas para usar

Um agente que só responde em texto entrega metade do trabalho. No WWA+ os agentes **produzem artefatos** (documentos, apresentações,
planilhas, relatórios, painéis, páginas, imagens, vídeos) e **mini apps** (ferramentas interativas com dados ao vivo, estado e permissões)
que a pessoa abre, usa, compartilha com o time e, quando faz sentido, envia para o cliente. É o sexto diferencial do produto
([01](01-visao-produto.md)): o resultado do trabalho do agente já vem na forma em que a empresa vai usá-lo.

Base conceitual: "tudo é app" ([20](20-plataforma-2027.md) §8), a aba de artefatos da sessão compartilhada ([19](19-multiplayer-e-compartilhamento.md))
e a UI gerada a partir de um catálogo ([30](30-interface-e-design.md)).

## O que os agentes produzem (exemplos por área)

| Área | Artefato | Mini app |
|---|---|---|
| Chefe | Relatório do mês em apresentação, com os números conferidos na fonte | Painel do fechamento que se atualiza sozinho até o último passo |
| Vendas | Proposta em PDF no tom da marca | **Simulador de proposta** enviado ao cliente: ele ajusta quantidade e prazo dentro das regras e aceita |
| Atendimento | Resumo da semana com motivos de contato | Página **"acompanhe seu pedido"** enviada no WhatsApp, lendo o status ao vivo |
| Finanças | Conciliação em planilha com as pendências | **Painel de cobrança** com a régua, os acordos e o botão "propor acordo" (com aprovação) |
| Marketing | Calendário editorial e os posts | Calendário interativo em que a pessoa arrasta, aprova e comenta cada post |
| RH | Parecer dos currículos | **Checklist de onboarding** que o novo funcionário abre no celular |
| Administrativo | Lista de contratos a vencer | Formulário de vistoria para o celular, com foto e assinatura |
| Assistente pessoal | Resumo do dia | Lista de tarefas do dia que a pessoa marca e o agente acompanha |

## Três níveis, do mais simples ao mais livre

O agente usa sempre o nível mais simples que resolve (doc 28: "se a resposta nunca muda, é código"; constituição, art. XIV).

| Nível | O que é | Quando | Como roda |
|---|---|---|---|
| **1 · Blocos na conversa** | Cards, tabelas, gráficos, formulários e aprovações do **catálogo tipado** | Resposta rápida dentro do chat | Componentes do design system validados por Zod; nenhum código do agente roda |
| **2 · Artefatos de tipo** | Documento, apresentação, planilha, relatório, painel e página feitos a partir de **tipos prontos**: o tipo cuida do visual e da interação, o agente escreve só os dados | A maior parte das entregas | O tipo é código da WWA (ou do parceiro, na Galeria), revisado; o agente preenche dados que o tipo valida |
| **3 · Mini apps** | Uma ferramenta sob medida escrita pelo agente (React + design system) | Quando nenhum tipo serve | **Sandbox isolado** com capacidades declaradas (abaixo) |

Os tipos garantem **marca consistente** (design system WWA ou white-label do parceiro), acessibilidade e exportação, e deixam o agente gastar
o esforço no conteúdo. Cada tipo exporta para o formato de escritório correspondente: documento → PDF e DOCX, apresentação → PPTX e PDF,
planilha → XLSX e CSV, página → HTML estático.

## Mini apps: o runtime e as capacidades

Um mini app é código feito por um agente, então ele nunca recebe acesso direto a nada. Ele declara **capacidades** no manifesto, a pessoa
aprova o que ele pode fazer na primeira publicação, e o runtime entrega só isso.

| Capacidade | O que libera | Regra |
|---|---|---|
| `dados` | Ler **consultas nomeadas** da empresa (guias de acesso, Modelo Canônico, doc [07](07-contexto-empresarial.md)) | Sempre com as permissões **de quem está vendo**, nunca de quem criou |
| `banco` | Um banco próprio do app (registros, respostas de formulário, estado) com regras de acesso por documento | Exclusão lógica, como no resto da plataforma |
| `sala` | Estado compartilhado ao vivo e presença (quem está vendo) | Respeita a régua de visibilidade de atividade |
| `quem_ve` | Identidade e papel de quem abriu | Só os campos que o app declarou |
| `agente` | Pedir algo a um agente (perguntar, resumir, gerar) | Com orçamento por app e por visitante; conta no consumo |
| `acoes` | Chamar ações da plataforma (criar tarefa, propor acordo, agendar) | Toda escrita passa pelo **preço de desfazer** e vira pedido de aprovação quando precisa (doc [28](28-harness-loop-grafo.md)) |
| `arquivos` | Receber arquivos e fotos | Antivírus, limite de tamanho, guardados no filesystem da organização |
| `downloads` | Gerar um arquivo para a pessoa baixar | — |
| `agenda` | Republicar sozinho por rotina ou listener (ex.: painel que se atualiza a cada hora) | Com marcador do último item e teto de gasto |

Capacidade não declarada não existe para o app. Mudar o manifesto pede nova aprovação.

### Isolamento

- Cada mini app roda em **origem própria** (`<app>.apps.wwa.plus` ou o domínio white-label do parceiro), num iframe com sandbox e CSP
  estrita: **sem rede direta**. Tudo passa por uma ponte (mensagens) com a plataforma, que aplica permissões, capacidades e limites.
- Segredos e chaves nunca entram no app; o que ele lê chega já filtrado.
- Bibliotecas só de uma lista permitida (React, componentes do design system, gráficos), com versão fixa.
- No desktop, o mesmo runtime numa webview isolada do Electron; no celular, numa webview com a mesma ponte (os níveis 1 e 2 podem
  renderizar nativos).
- Erro técnico nunca vai para a tela do visitante.

## Tabelas da organização

Além do banco próprio de cada mini app, a organização tem **tabelas compartilhadas** que agentes, mini apps e pessoas usam juntos
(controles, listas, cadastros simples, como "clientes em atraso negociados" ou "pedidos de compra"):
- cada tabela tem **dono da estrutura** (só ele muda colunas), permissões por time e departamento (doc 06 F3) e auditoria de cada mudança;
- exclusão lógica, versões das linhas e exportação para planilha;
- agentes acessam pelo Gateway (doc 33) com o preço de desfazer de cada ação (inserir e editar com limpeza; apagar em lote sem desfazer);
- não substitui o ERP nem o CRM: o que é sistema de registro fica na origem (doc 07); a tabela é para o que ainda não tem casa.

## Ciclo de vida

```
pedido ou rotina ──► agente escolhe o nível ──► produz com "concluído quando" ──► verificações ──► aba de artefatos da sessão
   ──► pessoa comenta trechos (o comentário volta ao agente) ──► nova versão ──► compartilhar ou publicar
   ──► (opcional) promover a app da empresa ou à Galeria
```

- **Versões** de tudo, com diferença entre versões e volta para qualquer uma; quem mudou (pessoa ou agente) fica registrado.
- **Comentários por trecho** que voltam ao agente como pedido de ajuste (doc 19).
- **Artefato vivo**: um painel pode ser republicado por uma rotina (doc 20), mostrando "atualizado há 5 minutos".
- **Promover**: um mini app que o time adotou vira um **app da empresa** no filesystem, que agentes alteram sob comando e que recebe as
  atualizações do original por mescla (doc 20). Os bons viram modelos na **Galeria** (doc [23](23-galeria-skills-e-agentes.md)).

## Verificações antes de entregar (doc 28 aplicado)

Todo artefato e mini app tem "concluído quando" e passa por verificações automáticas antes de chegar à pessoa:
- **Números conferidos na fonte**: todo número que veio de dados da empresa guarda a consulta que o gerou; o verificador refaz a consulta
  e compara (evidência determinística).
- **Renderiza**: abre no runtime, nos modos Roxo e Papel, em largura de computador e de celular, sem erro no console.
- **Acessibilidade** (contraste, botões reais, textos alternativos) e **marca** (tokens do design system ou do white-label).
- **Capacidades mínimas**: o manifesto não pede mais do que o app usa.
- Mini app que falha nas verificações volta para o agente com o retorno ESPERADO × VISTO; o mesmo resultado duas vezes escala para a pessoa.

## Compartilhar e publicar

| Alcance | Como | Portão |
|---|---|---|
| Pessoal | Só quem pediu | — |
| Time, departamento, organização | Pela régua de visibilidade (doc 06 F3) | Desfaz em um clique |
| **Fora da empresa** (cliente, fornecedor, candidato) | Link com validade, login opcional por link mágico, domínio white-label; pode ir no WhatsApp, e-mail ou site pela Uniq e pelo hub de conexões | **Sem desfazer**: uma pessoa aprova a publicação, com checagem de dados sensíveis (nada de dado pessoal de terceiros, valores internos ou segredos) |

Visitantes externos nunca veem a plataforma: veem só o artefato ou o mini app, com as capacidades que ele tem para visitantes (em geral
`banco` para respostas e `acoes` com aprovação). Toda visita e ação fica na auditoria.

## No resto do WWA+

- **API e MCP**: listar, criar, atualizar, versionar e publicar artefatos (conjunto "Artefatos" do servidor MCP, doc [29](29-servidor-mcp.md));
  a API de tarefas devolve artefatos como saída (UHP, doc 06 F5).
- **Harnesses de terceiros** (Claude Code, Codex, Hermes) também produzem artefatos: o driver recolhe os arquivos do turno e os entrega
  pelo mesmo ciclo (o cenário "artefato" da matriz de verificação, doc 09).
- **Consumo**: hospedagem, banco dos apps e visitas externas contam como consumo de plataforma em créditos; o plano define limites de
  apps publicados e de visitas.
- **Fábrica de conhecimento**: quando a pessoa corrige o mesmo detalhe de formato várias vezes, o Curador transforma isso em regra do tipo
  ou em skill (doc 24).

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 121 | **Artefatos de tipo** (documento, apresentação, planilha, relatório, painel, página), aba de artefatos, versões, comentários por trecho, exportação para formatos de escritório | MVP (E5) |
| 122 | **Runtime de mini apps** (origem própria, sandbox, ponte, capacidades declaradas e aprovadas, verificações antes de entregar) | MVP (E6) |
| 123 | **Publicação externa** (links com validade, login por link mágico, domínio white-label, envio pela Uniq, checagem de dados sensíveis, aprovação) | MVP (E6) |
| 124 | **Promoção a app da empresa e Galeria de mini apps** (fork, mescla de atualizações, modelos por área) | v0.2 |
