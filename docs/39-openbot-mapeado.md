# 39 · OpenBot mapeado: como replicar no WWA+ (sala limpa)

> O retrato do que ainda falta frente ao OpenBot, ao Orca e ao agentes.chat está no
> [doc 44](44-lacunas-orca-openbot-agentes-chat.md), de 22/12/2026, conferido no código.

Estudo da arquitetura do OpenBot (versão 0.81, licença PolyForm Noncommercial) feito pela leitura da documentação, da estrutura do
repositório e dos textos de interface, **escrito com as nossas palavras**. Pela regra de sala limpa (doc [05](05-referencias-open-source.md),
ADR 094), daqui sai só **especificação**: nenhuma linha de código, nome interno ou texto do OpenBot entra no WWA+. O código reaproveitável
vem de bases com licença permissiva: pacotes do t3code (MIT), núcleo do OpenMausBot (Apache-2.0), Hermes (MIT) e o que escrevermos.

## Como o OpenBot é montado (resumo)

| Parte | O que é | Stack |
|---|---|---|
| **App desktop** | O produto principal: o computador que roda os agentes ("host") guarda todos os dados (um SQLite com log de eventos e projeções, pastas por agente, pasta compartilhada, perfis de navegador) | Electron, SolidJS, Tailwind, Effect, `node:sqlite`, Bun no monorepo |
| **Nuvem de controle** | Só contas, convites, sessões, billing, créditos, catálogo do marketplace, sites publicados e ciclo de vida dos servidores hospedados; nunca conversas ou arquivos | Cloudflare Workers, D1, R2, Durable Object por host |
| **Acesso remoto** | Clientes falam com o host por WebRTC (canais de RPC, eventos e arquivos), com um servidor de sinalização e TURN; a nuvem nunca fica no caminho dos dados | Bun + Elysia, coturn |
| **Celular** | Agentes, canais, chat, workflows, tela remota, voz, relógio, Live Activities, push, cópia criptografada só de leitura | Expo, Skia |
| **Extensão do Chrome** | Painel lateral que é um cliente remoto e compartilha abas reais da pessoa com os agentes | Chrome MV3 |
| **Servidores hospedados** | Um sandbox por conta e por servidor, dorme após 15 minutos e acorda com cliente, rotina ou evento de canal | Linux sob Xvfb |

"Multi-tenant" no OpenBot quer dizer **uma instância por cliente**; o próprio projeto diz que não há isolamento de recursos entre inquilinos
no mesmo Mac. É exatamente o espaço que o WWA+ ocupa com multi-tenant de verdade.

## Módulo por módulo: equivalente no WWA+ e como construir

| Módulo do OpenBot | No WWA+ | Como construímos |
|---|---|---|
| Agentes com identidade, pasta de trabalho, skills, memória, rotinas; criados pedindo a outro agente | Agentes como membros (doc 34), criação em conversa (doc 36) | Nosso domínio (Postgres com RLS) + Context Fabric (doc 17) |
| Drivers por provedor (Codex App Server, Claude Agent SDK, ACP para os demais) e CLIs baixados, fixados e atualizados à parte | Drivers e vocabulário canônico (docs 08 e 09, ADR 061) | **Pacotes do t3code** (MIT) para os drivers; gerenciador de CLIs nosso, com **lista de bloqueio remota** de versões ruins |
| Pool de contas por provedor ("encher a primeira" ou "espalhar") e modelos reserva | Spec 081 e times de modelos (doc 22) | Nosso, no model gateway |
| Ponte MCP local com as ferramentas da plataforma, poucas diretas e o resto por busca | Gateway MCP e conjuntos por agente (doc 33) | Nosso |
| Caixa de entrada por agente, agendador com faixas, limites em camadas e motivos de espera; "direcionar ou enfileirar" mensagens que chegam durante um turno | Mailbox e atores (docs 09 e 20) | **Orca e t3code** como modelo; acrescentar **justiça e cotas por organização** |
| Um só "registro de atenção" para perguntas, aprovações, assumir navegador, segredos e formulários | Fila de atenção (doc 35) e portões (doc 28) | Nosso |
| Revisão de memória em segundo plano que transforma correções em skills | Learning Engine e Curador (docs 10 e 24) | **Hermes** (MIT) como base do harness |
| Cofre criptografado no chaveiro do sistema, chaves só por formulário, segredos mascarados em todo log | Cofre, segredos na saída, cofre ampliado (docs 33 e 37, spec 081) | Nosso; na nuvem, KMS; no desktop, chaveiro do sistema |
| Navegador por agente com perfis persistentes, assumir e entregar segredo por canal próprio | Navegador embutido e perfis (docs 08 e 37) | **OpenMausBot** (Apache) e nosso |
| Uso de computador e tela remota | Docs 12 e 37 | Avaliar bibliotecas permissivas no spike do desktop |
| Chats, threads laterais, canais com vários agentes, dono da tarefa e delegação | Docs 08, 19 e 20 | t3code + nosso |
| Marketplace com abas Agentes, Skills e Apps; app = servidor MCP + skills fixadas | Galeria como vitrine única (doc 23) e Batedor (doc 38) | Nosso |
| OAuth de MCP com renovação sem novo registro e **retorno do login retransmitido** quando o host é remoto | Gateway MCP (doc 33) | Nosso |
| Workflows em quadro de nós, revisões e detecção de conflito | Workflows como código em cartões (docs 20 e 36) | Nosso |
| Rotinas com agenda, webhook assinado com filtros, execuções perdidas, feed de calendário | Agenda dos agentes (doc 37) | Nosso |
| Uso por agente e créditos pré-pagos | Uso de modelos e créditos de plataforma (docs 06 e 37) | Nosso |
| Biblioteca com pastas virtuais, verificação de armazenamento | Biblioteca de arquivos (doc 37) | Nosso |
| Dynamic Island e **Doca de agentes** (faixa na borda da tela com os agentes, humor e caixa de envio) | Ilha (doc 35) | **OpenMausBot** se tiver equivalente; senão nosso |
| CRM experimental | **Uniq** (integrada, nunca fundida, doc 16) | Não construímos CRM próprio |
| Sites publicados por agentes | Artefatos e publicação externa (doc 31) | Nosso |
| **Tabelas compartilhadas** entre agentes, em que só o criador altera a estrutura | Banco dos mini apps (doc 31) | Acrescentar tabelas da organização (abaixo) |
| Blocos de interface tipados (confirmar, escolher, formulário) | Catálogo tipado, nível 1 (doc 31) | Nosso |
| Importar agentes e transferir a instância inteira | Importar e exportar (doc 37) | Nosso |
| Conexões de mensagem (Slack, Discord, Telegram, WhatsApp) com um agente que recebe cada conversa nova | Uniq e bots em ferramentas de trabalho (doc 13, spec 067) | Uniq + nosso |
| Uma única função de decisão de notificação para desktop, web e celular | Fila de atenção (doc 35) | Nosso |
| Celular com relógio e Live Activities | Doc 09 e doc 35 | Expo (já decidido) |

## Ideias novas que entram no plano

1. **Protocolo entre clientes e host com versões e negociação de capacidades**: cada versão do protocolo fica congelada com testes; recursos
   novos são anunciados como capacidades; clientes escondem o que o host não tem; **janela de suporte de 60 dias** para versões antigas
   (desktop e celular desatualizados continuam funcionando). Entra no doc 09.
2. **Cadeia de quem pediu** nas mensagens entre agentes: cada delegação carrega a lista de pessoas e agentes por trás do pedido, e uma
   ferramenta nunca passa do direito da pessoa que começou a cadeia (contra o "assistente confuso"). Entra nos docs 09 e 34.
3. **Direcionar ou enfileirar**: mensagem que chega com o agente ocupado ou entra no turno em andamento (quando o harness permite) ou espera
   na fila; a pessoa escolhe o padrão. Entra no doc 09.
4. **Retorno do login retransmitido**: quando o agente roda num host remoto ou na nuvem, o login OAuth acontece no navegador da pessoa e o
   retorno é repassado ao host. Entra no doc 33.
5. **Tabelas da organização**: dados em tabela que agentes e mini apps compartilham (listas, controles, cadastros simples), com dono da
   estrutura, permissões por time e exclusão lógica. Entra no doc 31.
6. **Doca de agentes** (opcional no desktop): faixa na borda da tela com os agentes do time, o estado de cada um e uma caixa de envio. Entra
   no doc 35.
7. **Extensão de navegador** (v0.2): painel lateral do WWA+ no Chrome e no Edge, com a opção de a pessoa compartilhar uma aba com um agente
   para ele agir com o login dela, sempre com aprovação. Entra no doc 08.
8. **Guardas no CI**: migrações congeladas e verificadas byte a byte contra a última versão; testes de preservação de dados para cada
   esquema lançado; **orçamento de bytes do contexto** que a plataforma injeta nos agentes; regras de lint com exemplos positivos e
   negativos; atualização do desktop em **liberação gradual** (por exemplo 10% primeiro). Entra nos docs 27 e 08.
9. **Lista de bloqueio remota de versões de CLIs** de provedores (Claude Code, Codex e outros) que quebraram. Entra no doc 08.

## Cobertura: tudo o que o OpenBot já lançou × o plano do WWA+

Comparamos as 1.146 entradas de "Adicionado" do changelog do OpenBot (da 0.1.0 à 0.81.2), agrupadas em **67 temas**, com o plano:
**40 já estavam cobertos**, **21 em parte** e **6 não estavam**. O que faltava entrou assim:

| Lacuna | Onde entrou |
|---|---|
| Narração com rótulo humano do passo e mensagem "trabalhando nisso" atualizada em canais externos | Doc 22 (narração de progresso) |
| Fila de mensagens editável, direcionar ou enfileirar, várias conversas por agente, cadeia de quem pediu | Doc 09, spec 152 |
| Cartão de plano antes de trabalho longo, com início automático configurável | Doc 28 |
| Gatilhos de Slack, Teams e GitHub no MVP e padrão Standard Webhooks | Doc 20 §6 |
| Políticas de rotina (execuções perdidas, conta no limite, ficar calado sem novidade) e feed de calendário | Doc 37 (Agenda) |
| Tabelas da organização | Doc 31, spec 151 |
| Códigos 2FA no cofre, gerenciadores de senha, importação de itens | Doc 37 (Cofre), spec 146 |
| Edição de workflow por várias pessoas; três primeiras tarefas ao publicar um agente | Doc 36 |
| Copiar configuração entre workspaces e de teste para produção | Doc 37 (Exportar e importar) |
| Uso e custo por skill | Doc 37 (Uso de modelos) |
| Conhecimento de como cada site funciona | Doc 24 |
| Conteúdo remoto nas respostas bloqueado por padrão | Doc 33 (Gateway) |
| Login retransmitido quando o agente roda num host remoto | Doc 33 |
| SSO e SCIM antecipados para a v0.2 | Spec 028 |
| RTL pronto na base de interface desde a E1 | Docs 14 e 27 |
| Cupons, indicação e códigos de crédito para clientes diretos | Doc 06 F4 |
| Doca de agentes no desktop | Doc 35 |
| Extensão de navegador com aba compartilhada | Doc 08, spec 150 |
| Página de status, canary de release, "O que há de novo", estados vazios com amostras | Spec 153 |
| Protocolo versionado entre clientes e host, lista de bloqueio de CLIs, guardas no CI | Docs 09, 08 e 27 |

Ficam para depois, sem pressa: voz para operadores (ditado e conversa), estúdio de mídia com vídeo no Tool Gateway (apoio ao Marketing),
navegador ao vivo no celular, proxy por perfil de navegador e pastas, fixados e silenciar na lista de agentes.

## O que o WWA+ faz diferente de propósito

| No OpenBot | No WWA+ | Por quê |
|---|---|---|
| Uma instância por cliente, dados só no host | Multi-tenant de verdade (Postgres com RLS, workspaces no servidor), desktop opcional | Empresas querem web, governança central e escala |
| Agentes com acesso total por padrão ("não é fronteira de segurança") | Sandbox por agente ou por usuário, autonomia N1 no início, portões pelo preço de desfazer | B2B não aceita acesso total por padrão |
| Agentes do mesmo usuário podem ler as chaves uns dos outros | Credenciais só no Gateway, nunca no agente | Isolamento entre agentes e entre áreas |
| Testes quase só ponta a ponta | Pirâmide com contratos, unidade nos domínios críticos e ponta a ponta nos caminhos de ouro | Domínio multi-tenant e financeiro precisa de testes finos |
| Comentários proibidos no código | Comentários só onde explicam o porquê | Preferência de time; não é decisão de produto |
| Carteira cripto e pagamentos autônomos | Só cartão, sempre com aprovação | Risco regulatório e de fraude em B2B |
| "Turbo" e aprovação permanente para todos os agentes | Autonomia conquistada por tipo de tarefa | Portões pelo preço de desfazer (doc 28) |
| Pedidos de estrela, posts e compartilhamento em redes dentro do app | Nada disso | Produto corporativo |
| Fundos animados e cores livres | Modos Roxo e Papel e tokens de marca | Design system e white-label |
| Análise de uso ligada por padrão no celular | Opt-in | LGPD e GDPR |
| 17 idiomas, relógio, Nix | pt-BR, en e es; sem relógio por enquanto | Foco no núcleo B2B |

## Ordem de construção

As ideias entram nas specs que já existem (009, 028, 030, 035, 081, 086, 091, 110, 116, 122, 127, 135, 139, 141, 142, 146) e em quatro
specs novas: 150 (extensão de navegador, v0.2), 151 (tabelas da organização, MVP), 152 (fila de mensagens e conversas paralelas, MVP) e
153 (operação de SaaS, v0.2).
