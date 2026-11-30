# 38 · Buscar e adicionar skills e agentes, e o Batedor

Três coisas que andam juntas: **adicionar uma skill tem de ser trivial**, **achar o agente ou a skill certa tem de ser uma busca só**, e um
agente interno, o **Batedor**, garimpa o mercado o tempo todo para trazer as skills e os agentes prontos que estão em alta, já verificados e
no formato do WWA+. Tudo aparece na vitrine da Galeria ([23](23-galeria-skills-e-agentes.md)).

## Adicionar uma skill em segundos

Quatro jeitos de começar, o mesmo final:

| Começo | Exemplo |
|---|---|
| **Pedir no chat** | "Aprenda a emitir boleto no Asaas" → o agente busca na empresa, na Galeria e no mercado e mostra as opções |
| **Colar um link** | Repositório no GitHub, página do skills.sh ou do agentskills.io, gist → o WWA+ importa e traduz para o formato dele |
| **Enviar um arquivo** | `SKILL.md`, pasta compactada ou um **documento de procedimento** da empresa (PDF, DOCX) que vira skill (doc 36) |
| **Da Galeria** | "Adicionar ao agente" num cartão |

```
começo ─► cartão da skill ─► escolher agentes (ou o time inteiro) ─► experimentar numa conversa ─► ativar
```

- O **cartão da skill** mostra: o que ela ensina, de onde veio e quem fez (com crédito ao autor), licença, selo (Verificado, Descoberto pelo
  Batedor, Comunidade, Da sua empresa), as ferramentas e conexões que ela usa (com o preço de desfazer de cada uma), as permissões que pede, o
  **custo de contexto** (quanto ela pesa no agente) e o resultado das verificações.
- Se a skill precisa de uma conexão que a empresa não tem, o cartão já oferece conectar (doc 33).
- **Orçamento de fricção: até 30 segundos e 2 cliques** do link ou do pedido até a skill ativa num agente (quando as conexões existem).
- A política da organização decide se skills **não verificadas** podem ser instaladas, por quem, e em quais agentes.

## Uma busca só

A mesma caixa de busca (no topo da Galeria, na paleta de comandos `Ctrl/Cmd+K`, no chat e no MCP do WWA+) procura em **agentes, times,
skills, apps, conexões e workflows**, na empresa, na Galeria e no mercado:
- Aceita **linguagem natural**: "algo que concilie o extrato do Itaú com o Omie", "agente de SDR que fale espanhol".
- Os resultados vêm separados por origem: **na sua empresa**, **na Galeria** (verificados) e **no mercado** (descobertos, ainda não
  verificados, com aviso).
- A ordem combina: o quanto resolve o pedido, se **funciona com o que já está conectado**, o selo e a taxa de sucesso medida (doc 23), e a
  popularidade. **Fama não passa na frente de qualidade**: um item em alta mas sem verificação nunca fica acima de um verificado que resolve
  o mesmo problema.
- Cada resultado abre o cartão com "experimentar" e "adicionar".

## O Batedor: um agente que garimpa o mercado

O Batedor é um **agente de serviço** (doc 34) que procura, avalia e traz skills e agentes prontos de fora.

### Duas formas de trabalhar

| Forma | Quem usa | O que faz |
|---|---|---|
| **Curadoria contínua** (da WWA) | A equipe de curadoria no backoffice | Roda todo dia, acompanha as fontes, monta candidatos e entrega uma fila de curadoria; o que é aprovado vai para a Galeria pública como **Descoberto pelo Batedor** e, depois do selo, **Verificado** |
| **Sob demanda** (de cada organização) | Qualquer pessoa com permissão | "Batedor, ache uma skill para emitir NF-e de serviço em Curitiba": busca agora no mercado e traz candidatos já convertidos, marcados como não verificados, para a política da organização decidir |

### Fontes que ele acompanha

Registros de skills (skills.sh, agentskills.io), repositórios com `SKILL.md` e agentes em alta no GitHub, o registro oficial de MCP e os
catálogos do Composio e do Pipedream (doc 33), marketplaces de plugins de ferramentas de agentes, coleções abertas de agentes (como o The
Agency e o `wshobson/agents`, doc 05) e, como sinal, menções em comunidades e notícias. Sinais de "em alta": crescimento de estrelas,
instalações, menções e atualizações recentes.

### O caminho de cada candidato

```
achar ─► licença ─► segurança ─► converter ─► testar ─► curadoria humana ─► publicar ─► acompanhar a origem
```

| Etapa | O que acontece |
|---|---|
| **Licença** | Só entra o que tem licença compatível (MIT, Apache-2.0, BSD e equivalentes para texto); licença não comercial, sem licença ou incerta fica de fora ou vira só referência (sala limpa, doc 05). O autor sempre recebe crédito |
| **Segurança** | Varredura de injeção de prompt nas instruções, comandos perigosos, envio de dados para fora, scripts e dependências; execução só em sandbox |
| **Converter** | Traduz para o formato do WWA+: `SKILL.md` com manifesto de permissões, preço de desfazer das ferramentas, conexões necessárias; agentes viram **perfil de membro** (doc 34) com constituição da área; textos localizados em pt-BR, en e es |
| **Testar** | Roda nos verificadores do Laboratório e da Galeria (docs 18 e 23) com tarefas da área; mede custo de contexto e duplicidade com o que já existe |
| **Curadoria humana** | Uma pessoa da equipe de curadoria aprova, ajusta ou recusa com motivo; nada vai para a Galeria pública só pela decisão do Batedor |
| **Acompanhar** | Quando a origem lança versão nova, o Batedor refaz o caminho e oferece a atualização com "manter a minha ou trocar" (doc 23) |

O Batedor também traz **agentes prontos do mercado** pelo mesmo caminho, convertidos em membros com área, função, constituição e conexões
sugeridas.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 148 | **Adicionar skill e busca unificada** (quatro começos, cartão da skill com custo de contexto e verificações, experimentar e ativar; busca em linguagem natural na empresa, na Galeria e no mercado, com ordem que não deixa fama passar qualidade; política para itens não verificados) | MVP (E5) |
| 149 | **Batedor** (curadoria contínua com fila no backoffice, busca sob demanda por organização, licença, segurança, conversão, testes, curadoria humana e acompanhamento da origem) | MVP (E5, sob demanda) · v0.2 (curadoria contínua) |
