# 29 · Servidor MCP do WWA+ (desde o v0)

Desde o primeiro núcleo, o WWA+ expõe um **servidor MCP** para que qualquer agente (Claude Code, Claude Desktop, ChatGPT, Cursor, Codex,
Hermes, OpenClaw, n8n ou outro cliente MCP) **controle os agentes e a plataforma**: criar e ajustar agentes, executar tarefas, acompanhar,
parar, consultar o Cérebro, ver consumo e pendências. Antes ele estava previsto para a v1; foi antecipado para a etapa **E2** (ADR 082),
porque é o jeito com menos fricção de operar o WWA+ de onde a pessoa já trabalha, e porque os próprios agentes do WWA+ usam as mesmas tools.

**O que já existe (spec [116](../specs/116-servidor-mcp/spec.md)):** `<app>/mcp` no mesmo domínio do app, com OAuth, código de pareamento e
chave de API; os conjuntos Manual, Agentes, Tarefas, Inbox e Emergência ligados e Memória, Apps e Consumo opcionais; `wwa mcp`. Os nomes das
ferramentas são em inglês (ADR 101), como `tasks_run` e `request_status`. O resto deste documento é o desenho completo.

Referências: o servidor MCP da Uniq (lido como documentação, nunca fundido, doc [15](15-uniq-no-fluxo.md)), a fronteira do plano de
controle do OpenMausBot e o UHP do HarnessRouter (doc [05](05-referencias-open-source.md)).

## Princípios

1. **Paridade gerada dos contratos.** O que a UI faz, a API faz e o MCP faz. As tools são **geradas dos mesmos contratos oRPC + Zod** da
   API (nome, descrição trilíngue, `inputSchema` com `enum` e `items`); um teste do CI chama **toda tool do `tools/list`** e trava que
   cada uma chama a rota de verdade. A tool faz exatamente o que a rota faz, com as mesmas regras.
2. **Cada etapa entrega as suas tools.** Módulo novo nasce com as tools dele; não existe "depois a gente expõe no MCP".
3. **Quem conectou é o limite.** A conexão age como a pessoa que a aprovou (Principal tipado), com o RBAC dela e o escopo escolhido; nunca
   com mais.
4. **O MCP nunca aprova.** Ele pode pedir e consultar o status de uma aprovação, mas quem aprova é uma pessoa no app (web, desktop ou
   celular). O mesmo sistema não inventa o plano, aprova o risco e executa o efeito (doc [28](28-harness-loop-grafo.md)).
5. **Poucas tools por vez.** Ferramenta demais é mais chance de escolha errada (doc 28): a conexão recebe um **conjunto padrão pequeno** e
   descobre o resto por busca (`buscar_ferramentas`), em conjuntos que a pessoa liga no consentimento.

## Endereço e transporte

| Item | Como |
|---|---|
| Endpoint | `https://mcp.wwa.plus/mcp` (subdomínio próprio, só a superfície MCP; outro caminho responde 404); white-label em `mcp.<marca>` sem configuração extra |
| Transporte | Streamable HTTP, JSON-RPC 2.0, revisão do protocolo negociada no `initialize` |
| Local | `wwa mcp` (CLI) fala stdio para clientes que só falam stdio e, no desktop, aponta para o host local (agentes locais) |
| Descoberta | `GET /info` (guia com endpoint, autenticação, catálogo e snippets por cliente) e `/.well-known/mcp.json` |

## Conectar sem copiar chave

| Jeito | Para quem |
|---|---|
| **OAuth 2.1 com registro dinâmico de cliente** | Conectores nativos (Claude, ChatGPT e outros): a pessoa faz login e escolhe na tela de consentimento |
| **Código de pareamento** (estilo *device code*) | CLIs e agentes: o cliente mostra um código, a pessoa aprova no app (ou no celular) e o cliente recebe uma credencial escopada, entregue uma única vez; expira em 10 minutos |
| **Chave de API** `wwa_live_…` / `wwa_test_…` | Automação e servidores; escopo e ambiente na própria chave |

Na tela de consentimento a pessoa escolhe **organização e workspace**, **ambiente** (`test` é o sandbox, doc 06 F5), **escopo** (ler,
operar, administrar) e os **conjuntos de tools**. Toda conexão aparece no app com último uso, escopo e botão de revogar.

## O que o MCP faz (conjuntos de tools)

| Conjunto | Tools (exemplos) | Padrão |
|---|---|---|
| **Manual** | `guia_wwa` (panorama ou um módulo), `como_resolver` (necessidade de negócio → plano com as tools que executam e o que o plano libera), `meu_plano`, `docs_dev`, `instrucoes_de_conexao`, `buscar_ferramentas` | Ligado |
| **Agentes** | listar e ver agentes, criar a partir da Galeria (replicar), ajustar instruções, skills, modelo e esforço, testar no sandbox, publicar, ligar e desligar | Ligado |
| **Tarefas** | `executar_tarefa` (agente + pedido + "concluído quando"), acompanhar, continuar, cancelar, baixar artefatos (mesmo contrato da API de tarefas compatível com o UHP, doc 06 F5) | Ligado |
| **Inbox e aprovações** | listar pendências, ver o card de uma aprovação, `status_aprovacao` | Ligado (só leitura) |
| **Emergência** | parar um agente, parar todos de um workspace, retomar | Ligado |
| **Cérebro** | buscar, ler página, `sinalizar_conhecimento` (doc [24](24-cerebro-wiki-viva.md)), propor mudança | Opcional |
| **Conexões** | status e saúde; iniciar uma conexão devolve o link para a pessoa concluir | Opcional |
| **Consumo** | créditos, custo por agente e por tarefa, uso do plano | Opcional |
| **Time e workspace** | membros, times e constituição (leitura); propor mudança de constituição | Opcional |
| **Artefatos** | listar, criar, atualizar, versionar, exportar e pedir publicação de artefatos e mini apps (doc [31](31-artefatos-e-mini-apps.md)); publicar fora da empresa sempre vira pedido de aprovação | Opcional |

**Resources** (`wwa://guia/visao-geral`, `wwa://guia/modulos/<chave>`, `wwa://dev/<seção>`) entregam o mesmo manual como documento, e
**prompts** viram atalhos no cliente (`tour`, `montar_time`, `resolver_demanda`, `criar_agente`), no idioma da conta. O `initialize` manda
nas `instructions` o roteiro (consulte o manual em vez de responder de memória) e o aviso de segurança.

## Escrita governada (o dial da conexão)

- **Leitura** roda na hora.
- **Escrita** passa pelo **preço de desfazer** da ação (doc 28) e pelo dial de autonomia que a pessoa escolheu para a conexão:
  - desfaz em um clique: roda, se o escopo é "operar";
  - desfaz com limpeza: roda só se o dial liberar; senão vira pedido de aprovação;
  - sem desfazer: **sempre** vira pedido de aprovação.
- O pedido aparece no inbox (e no celular) como **frase de gente**, nunca como o JSON dos argumentos. A tool responde
  `{"status": "pendente_aprovacao", "aprovacao_id": …}` e o cliente acompanha com `status_aprovacao`.
- Toda ação que rodou gera **recibo assinado** e entra na auditoria com a origem `mcp` e a conexão.

## O que nunca passa pelo MCP

Decidir aprovações; ler ou criar credenciais, segredos e chaves de API; meios de pagamento e mudança de plano; transferir a posse da
organização; impersonar; ciclo de vida de computadores e ambientes da WWA+ Cloud. Exclusão (sempre lógica) vira pedido de aprovação.

## Segurança da resposta

O que o MCP devolve vai para o modelo de um terceiro, que repete, grava em log e repassa. Então nenhuma resposta depende de cada tool acertar:
- uma **guarda de resposta** final mascara cabeçalhos de autenticação, tokens e JWT em toda resposta, de sucesso ou erro;
- **erro técnico nunca sai** (SQL, rede, pilha): vira frase simples; o original vai para o log mascarado;
- conteúdo vindo de clientes finais, páginas e documentos é marcado como **dado não confiável**, nunca como instrução;
- limite de taxa por conexão, trace W3C e idempotência nas escritas, como na API.

## Os agentes do WWA+ usam as mesmas tools

O Chefe, o Assistente pessoal e o modo "operar a plataforma" dos agentes chamam **as mesmas tools**, com as permissões do agente e da
pessoa por trás dele. Isso mantém uma regra só: o que um agente interno pode fazer é exatamente o que uma conexão externa com o mesmo
escopo pode fazer.

## Relação com os outros servidores MCP do WWA+

| Servidor | Para quê | Doc |
|---|---|---|
| **MCP da plataforma** (este) | Controlar agentes e o WWA+ de fora | 29 |
| `team` | Mensagens entre agentes num host | [08](08-workspace-desktop.md) |
| Orquestrador (`delegate_task`, `ask`, `reply`, `report_done`) | Colaboração dentro de um Run | [09](09-orquestracao-e-controle-remoto.md) |
| Memória e contexto da empresa | Memória e Cérebro para harnesses de terceiros | [17](17-contexto-compartilhado-entre-provedores.md) |

## Ordem de construção

| Etapa | Entrega |
|---|---|
| **E2** | Servidor, OAuth com registro dinâmico, código de pareamento, chaves escopadas, conjuntos Manual, Agentes, Tarefas, Inbox (leitura) e Emergência, guarda de resposta, teste que executa toda tool |
| **E3** | Cérebro e `sinalizar_conhecimento` |
| **E4–E6** | Conexões, Consumo, Time e workspace; prompts e resources completos |
| **Depois do núcleo** | `wwa mcp` apontando para o host desktop; MCP por agente (um endpoint que fala com um agente só, para embutir em outro produto) |
