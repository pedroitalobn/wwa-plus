# 09 · Orquestração, harness e controle remoto (mobile)

## Termos

| Termo | O que é | No WWA+ |
|---|---|---|
| **Harness** | O programa que *executa um agente*: loop de turnos, chamadas ao modelo, ferramentas, permissões, contexto | Claude Code, Codex, agentes ACP, **Hermes** (padrão) e o harness próprio da cloud |
| **Coordenador** | Agente (ou fluxo) que *divide o trabalho*, escolhe quem executa e valida o resultado | Agente coordenador, fluxo do Flow Builder ou Run de um Pack |
| **Orquestrador** | Infraestrutura que *executa as decisões*: inicia agentes, entrega mensagens, mantém estado, resolve dependências, tenta de novo, recupera | O host do WWA+ (desktop, headless ou gerenciado) e o runtime da cloud |
| **Plano de controle** | Identidade, organizações, funções, registro de ambientes e dispositivos, políticas, relay, push, auditoria | Cloud WWA+ |
| **Cliente** | Interface que controla ambientes remotamente | Desktop, web, mobile, CLI, outros agentes via MCP |

## Decisão 1 · Qual referência usar para orquestração

**Base técnica: [t3code](https://github.com/pingdotgg/t3code) (MIT).** É o "plano de controle open source para agentes": um servidor
que executa os agentes onde o workspace está e clientes desktop, web e mobile que o controlam remotamente. Usa exatamente a nossa stack
(TypeScript, **Effect**, Electron, React, Expo, pnpm). Análise completa em [05](05-referencias-open-source.md).

| Papel | Referência | Por quê |
|---|---|---|
| **Arquitetura e código de orquestração, harness e remoto** | **t3code** (MIT: código reaproveitável com atribuição e marca própria) | Orquestrador com event sourcing, adaptadores de provedor por capacidade, ACP estrito, runtime de conexão compartilhado web/desktop/mobile, relay, pareamento, políticas gerenciadas |
| **Produto e UX do workspace de colegas** | **OpenBot** (não comercial: só ideias) | Agentes persistentes, filas, mensagens entre agentes, chats compartilhados, rotinas, canais |
| **Capacidades do agente padrão** | **Hermes Agent** (MIT) | Loop de aprendizado, memória, skills, ferramentas, gateway de canais |
| **Protocolos** | Especificações [ACP](https://agentclientprotocol.com) e [MCP](https://modelcontextprotocol.io) | Padrão aberto entre orquestrador ↔ agentes e agentes ↔ ferramentas |
| **Execução durável na cloud** | Rakazo (Apache-2.0) | Lease + fencing no Postgres |

**Documentos a seguir** (do t3code, em `docs/internals/`): `01_architecture`, `02_effect-services`, `03_providers`, `04_environment-auth`,
`05_remote`, `06_t3-connect`, `09_connection-runtime`, `adding-a-provider`. Eles viram a base do `plan.md` das specs de orquestração.

### Como o orquestrador funciona (padrão do t3code, adaptado)

```
 Cliente (desktop/web/mobile/MCP) ──RPC tipado──►  Comando
                                                     │
                                       ┌─────────────▼─────────────┐
                                       │ Orchestrator (decide)      │  puro: sem I/O, serializa comandos
                                       └─────────────┬─────────────┘
                                                     │ eventos
                                       ┌─────────────▼─────────────┐
                                       │ EventSink (1 transação)    │  eventos + projeções + recibo do comando
                                       │                            │  + efeitos no outbox
                                       └──────┬──────────────┬─────┘
                                  notifica    │              │ outbox
                         assinantes (clientes)▼              ▼
                                                    ┌───────────────────┐
                                                    │ EffectWorker      │  chama provedor, checkpoint, canal,
                                                    │ (efeitos após     │  ferramenta... e devolve o resultado
                                                    │  o commit)        │  como novo comando
                                                    └───────────────────┘
```

Regras que adotamos:
- **Ack de comando = intenção gravada**, não trabalho concluído. Nunca I/O externo dentro da decisão ou da transação.
- **Projeções gravadas são a fonte da verdade**; clientes recebem só o estado de que precisam (assinaturas).
- **Efeitos ligados a um processo de provedor perdido são aposentados na recuperação**, não repetidos (evita ação duplicada).
- **Fim do turno do provedor ≠ trabalho de acompanhamento concluído** (checkpoint, diff, entrega no canal): marcos separados.
- **Capacidades honestas**: o provedor declara só o que suporta (fork, rollback, steering, sub-agentes, modos de permissão);
  o orquestrador degrada pela capacidade, **nunca pelo nome do provedor**, e nunca finge um modo de permissão respondendo aprovações sozinho.
- **ACP estrito** para agentes de terceiros: sem exceções por agente no adaptador genérico.

## Colaboração entre agentes: o sistema operacional de agentes da empresa

Iniciar vários agentes ao mesmo tempo é fácil. O difícil é fazer com que eles **deleguem, se comuniquem, transfiram contexto e se
recuperem de erros** de forma confiável, sendo que Claude Code, Codex, Hermes, agentes ACP e o WWA+ Harness têm cada um sua própria
sessão, contexto e ferramentas. O WWA+ combina os dois caminhos estudados: **T3 Code** (delegação por MCP, eventos, transferência de
contexto) e **Orca** (Run/Task/Dispatch, caixa de entrada, DAG).

### Duas camadas que não se misturam

| Camada | Quem é | Responsabilidade |
|---|---|---|
| **Coordenador** | Um agente (ou um fluxo determinístico, ou os dois) | Entender o pedido, dividir em tarefas, escolher quem executa, **validar o resultado** contra os critérios de aceite |
| **Orquestrador** | Infraestrutura do WWA+ (não é um LLM) | Iniciar agentes, entregar mensagens, manter estado, resolver dependências, aplicar políticas e créditos, tentar de novo e recuperar após falha |

Exemplo de negócio: o coordenador pede ao **agente analista** que levante os títulos vencidos, ao **agente de cobrança** que negocie e ao
**agente revisor** que confira propostas de desconto antes da aprovação humana. O coordenador decide a divisão; o orquestrador garante
que isso aconteça de forma estável.

### Dois jeitos de delegar, o mesmo motor

| Entrada | Como o agente usa | Inspiração |
|---|---|---|
| **Ferramentas MCP do orquestrador** (padrão) | Todo agente (Claude Code, Codex, ACP, Hermes, WWA+ Harness) recebe um servidor MCP com `delegate_task`, `ask`, `reply`, `report_done`, `task_status`, `list_agents`. Em `delegate_task` informa: agente de destino (ou "o melhor para o papel"), descrição, **papel**, modo de isolamento do workspace e **modo de execução** (assíncrono, esperar resultado, ou repassar sem retorno) | T3 Code (`delegate_task` no Orchestrator MCP Server) |
| **CLI + skill** | `wwa orchestration task-create / worker-start / send / check`, ensinada por uma skill versionada junto com o binário | Orca (protocolo de CLI + skill de orquestração) |

As duas entradas viram os **mesmos comandos** no orquestrador; nenhum agente precisa saber como os outros são iniciados.

### Modelo de dados da colaboração

| Entidade | O que é | Detalhes |
|---|---|---|
| **Run** | O processo completo (ex.: "Fechar o mês de novembro") | Caixa de entrada do coordenador, orçamento total, prazo |
| **Task** | Uma tarefa com especificação, critérios de aceite, **dependências (DAG)**, escopo de permissões e orçamento | Estados: pendente → pronta → despachada → concluída / falhou / bloqueada |
| **Dispatch** | **Uma tentativa** de executar a Task por um Worker específico | Tem ID próprio e é a única autoridade sobre a conclusão daquela tentativa |
| **Worker** | O agente que executa (harness + modelo + esforço + local) | WWA+ Harness, Claude Code, Codex, ACP; desktop, servidor ou WWA+ Cloud |
| **Thread filha** | A conversa do Worker, ligada à **árvore de execução** da conversa do coordenador | Visível em "conversa completa"; aprovações dela aparecem na conversa do pai |
| **Mensagem** | Correio tipado: `status`, `ask`, `reply`, `escalation`, `heartbeat`, `report_done` | Persistida como evento; o orquestrador entrega e **acorda** o destinatário |
| **Decision gate** | Pergunta que bloqueia uma Task até alguém decidir | Pode ser respondida por um humano no celular |
| **Crew** | Painel ao vivo da equipe de agentes | Web, desktop e celular |

**Por que separar Task e Dispatch:** se um Worker demora demais e a Task é redistribuída para outro, um aviso de conclusão atrasado do
Worker antigo chega com um Dispatch ID **obsoleto** e é **rejeitado** (fencing), sem alterar o estado atual da tarefa.

**DAG automático:** quando todas as dependências de uma Task terminam, o orquestrador a marca como **pronta** e acorda o coordenador
para escolher o Worker (ou despacha sozinho, se a Task já tiver um papel com agente padrão).

### Transferência de contexto entre agentes

O WWA+ separa a **Conversa** (`AppThread`: objeto de primeira classe, como um chat do WhatsApp ou uma thread de e-mail, onde os agentes
**publicam por ferramenta**) das **sessões nativas de cada provedor** (`ProviderThread`, do Claude Code, do Codex etc.), que ficam para
inspeção e depuração (doc 20):
- Cada sessão nativa guarda um **cursor** de até onde ela já viu a conversa.
- Ao voltar para um agente que já participou (Codex → Claude → Codex), o WWA+ **retoma a sessão nativa original** e envia **só o trecho
  que faltou**, sem reenviar tudo a cada troca (menos tokens, menos créditos).
- Quando a sessão nativa não pode ser retomada (expirou, outra máquina), entra o **handoff portátil**: um resumo estruturado (objetivo,
  decisões, estado, pendências, arquivos/registros tocados) gerado dentro de um orçamento de tokens.
- Limite conhecido: estado de raciocínio interno e cache de cada modelo não são compartilháveis entre agentes diferentes.

### Isolamento: o "worktree" das tarefas de negócio

Em código, T3 Code e Orca isolam trabalhos paralelos com Git Worktree. Para tarefas de negócio, o WWA+ usa o equivalente:

| Mecanismo | O que evita |
|---|---|
| **Workspace isolado por Worker** (pasta e sandbox próprios no desktop ou na WWA+ Cloud) | Arquivos e execuções se atropelando |
| **Rascunho transacional** (propostas, mensagens, lançamentos e alterações ficam como rascunho até a Task ser aceita e aprovada) | Ação externa feita por um Worker que depois é descartado |
| **Trava por recurso** (conversa, contato, negócio, título) com dono e prazo | Dois agentes respondendo o mesmo cliente ou mexendo no mesmo registro |
| **Revisor obrigatório** (maker-checker) para Tasks sensíveis | Um agente valida o trabalho de outro antes da aprovação humana |
| **Execução comparativa** (a mesma Task em dois agentes) | Escolher o melhor resultado em tarefas críticas |

### Mensagens que chegam com o agente ocupado
- **Direcionar ou enfileirar**: uma mensagem nova entra no turno em andamento (quando o harness permite direcionar) ou espera na fila;
  cada agente tem um padrão e a pessoa pode trocar na hora.
- A **fila é visível e editável**: editar, reordenar, enviar agora, apagar ou transformar a mensagem numa nova conversa paralela; quando
  não deu para direcionar, aparece o motivo em palavras.
- Um agente pode ter **várias conversas em paralelo**, dentro de um limite de concorrência por agente e por organização (justiça entre
  organizações no agendador), com arquivo e busca de conversas.

### Cadeia de quem pediu
Cada delegação entre agentes carrega a **cadeia de quem pediu** (pessoas e agentes por trás do pedido). Uma ferramenta chamada no fim da
cadeia nunca passa do direito da **pessoa que começou** a cadeia (doc [34](34-agentes-como-membros.md)), o que evita o "assistente confuso"
(um agente com mais permissão fazendo por outro o que este não poderia).

### Protocolo entre clientes e host
O protocolo que web, desktop, celular e extensão usam para falar com a nuvem e com hosts tem **versões congeladas** com testes de
compatibilidade, **negociação de capacidades** (o cliente esconde o que o host não anuncia) e **janela de suporte de 60 dias** para versões
antigas, para que clientes desatualizados continuem funcionando enquanto atualizam (ideia do OpenBot, doc [39](39-openbot-mapeado.md)).

### Estado e recuperação

- **Observar → Atualizar fatos → Derivar** (Agent Orchestrator): status exibido (trabalhando, precisa de você, falhou) é **calculado na
  leitura** a partir de fatos duráveis, nunca gravado.
- **Host destacado por sessão de agente**: reiniciar ou atualizar o app/daemon não interrompe turnos em andamento; correlação de mensagens,
  interações pendentes e reenvio confirmado de prompts sobrevivem à troca.
- **Ciclo de feedback para o dono**: aprovação negada, reclamação, pagamento recusado ou erro de lançamento voltam para o agente dono da
  tarefa até ficar resolvido; um **revisor** lê antes da pessoa.

- **Tudo é evento**: delegação, mensagens, chamadas de ferramenta, resultados e checkpoints, gravados com projeções e outbox **na mesma
  transação**; efeitos externos só depois do commit (base do t3code).
- **Heartbeat e prazo por Dispatch**: sem sinal no prazo, o orquestrador marca a tentativa como perdida e redistribui (com fencing).
- **Efeitos de um processo de provedor perdido são aposentados**, nunca repetidos.
- **Retentativas explícitas e idempotentes** (ID de requisição reaproveitado; retentativa não herda posição implicitamente).
- **Clientes assinam mudanças** (web, desktop, celular) e retomam do ponto certo ao reconectar.
- **Conclusão honesta**: "concluída" mesmo com achados ruins (listados); "falhou" só quando não conseguiu executar.
- **Contrato de conclusão** (doc 22): todo resultado fecha com **ENTREGUE · PRECISA CONFERIR · BLOQUEADO: <o que você precisa fazer>**,
  que define a raia no inbox e no painel da equipe.
- **Aprovações não sobem de autoridade**: pedidos de permissão de Workers vão para humanos; o coordenador pode negar com motivo e só
  aprova se a política da organização e a autonomia conquistada permitirem (doc 10).
- **Coordenador não espera ocupado**: despacha, encerra o turno e é acordado por eventos; só consome créditos quando há algo a fazer.

### Check-ins, vigilância e conversas laterais

- **Check-ins** agendados pelo próprio agente ou pela pessoa ("confira em 2 horas se o cliente pagou").
- **Vigiar eventos**: o agente e o ambiente dormem e acordam com o evento (pagamento, aprovação, resposta do cliente, ticket, relatório).
- **Conversas laterais**: perguntar sobre o trabalho sem interromper o agente.
- **/recap com fontes** para quem chega depois numa sessão compartilhada (doc 19).

### Coordenadores determinísticos, agênticos ou híbridos

- **Fluxos como código** (TypeScript, como o workflow experimental do T3 Code) e o **Flow Builder** compilam para um **modelo de Run**
  (DAG de Tasks com papéis). Packs trazem Runs prontos (ex.: "fechamento mensal", "onboarding de cliente", "lançamento de campanha").
- Um Run pode ser **determinístico** (o fluxo decide a ordem), **agêntico** (um agente coordenador decide) ou **híbrido** (o fluxo fixa
  as etapas obrigatórias e o agente decide dentro delas).
- O Learning Engine (doc 10) aprende **qual agente e modelo funcionam melhor para cada papel** a partir dos resultados dos Runs.

### A analogia com um sistema operacional

| Sistema operacional | WWA+ |
|---|---|
| Processo | Agente (Worker) |
| Escalonador | Orquestrador |
| Comunicação entre processos (IPC) | Caixa de entrada (Mailbox) |
| Migração de contexto | Transferência de contexto (AppThread ↔ ProviderThread, handoff portátil) |
| Persistência e recuperação | Event store, projeções, outbox |
| Isolamento de memória/espaço | Workspace isolado, rascunho transacional, travas por recurso |
| Gestão de dependências | DAG de Tasks |
| Permissões | Funções, roles, políticas, autonomia conquistada |
| Cotas | Créditos e orçamentos |

É exatamente a proposta do produto: **o sistema operacional de agentes da empresa**. O desafio nunca foi rodar muitos agentes ao mesmo
tempo, e sim dividir o trabalho, comunicar, esperar, transferir contexto e tolerar falhas até que resultados dispersos virem uma entrega.

## Decisão 2 · Qual harness

Não vamos escrever um harness novo para o desktop: **orquestramos harnesses existentes** e mantemos um harness próprio enxuto só onde nenhum serve.

| Onde | Harness | Observação |
|---|---|---|
| Desktop / host | **Claude Code** (Claude Agent SDK) | Chave de API da organização (ver termos em [08](08-workspace-desktop.md#termos-dos-provedores-obrigatório-ler)) |
| Desktop / host | **Codex** (Codex App Server) | |
| Desktop / host | **Agentes ACP** (Grok, OpenCode, Gemini, Cursor, Cline, Kimi, Devin, Copilot, Mistral Vibe, Hermes…) | Adaptador ACP genérico e estrito |
| Desktop / host (padrão) | **Hermes Agent** empacotado (MIT), via ACP, apontado para o model gateway do WWA+ | Agente pronto para quem não tem assinatura; cobrado em créditos (ADR 021) |
| Cloud e host | **WWA+ Harness** (TS + Effect, portado do desenho do Hermes), autogerenciável e com aprendizado efetivo | Multi-tenant, agnóstico de LLM, governado; fala ACP; ver [10](10-harness-wwa.md) (ADR 029 decidida) |
| Cloud (agentes autônomos longos) | Hermes ou Claude Code em **sandbox** por tarefa | Opcional, v0.2+ |

O contrato de **driver** (detect, install, auth, session, turn, events, permissions, compact, models, usage) é o mesmo nos dois mundos,
então um agente pode migrar do desktop para a cloud mudando só o driver.

### Harnesses como backends plugáveis (compatível com UHP)

O [Unified Harness Protocol](05-referencias-open-source.md#harnessrouter-harnessrouterharnessrouter--apache-20) padroniza o lado de **fora**
do harness (como um produto dirige uma tarefa), enquanto o contrato de driver padroniza o lado de **dentro** (como o host fala com cada CLI).
O WWA+ adota os dois:

| Camada | Contrato | No WWA+ |
|---|---|---|
| Produto → plataforma | **UHP** (tarefa no formato Responses, `harness_id`, SSE, `previous_response_id`, arquivos, cancelamento, falhas) | API pública de tarefas (doc 06 F5); qualquer cliente que fala Responses dirige um agente WWA+ |
| Plataforma → harness | Contrato de driver + vocabulário canônico (ADR 061) | Drivers de Claude Code, Codex, ACP, Hermes e WWA+ Harness |
| Plataforma → outro servidor UHP | Driver **UHP genérico** | Um servidor UHP do cliente (ex.: HarnessRouter self-hosted) vira mais um harness disponível |

**Matriz de verificação de harness** (spec 108), rodada no CI e antes de liberar um harness ou modelo no catálogo:

| Cenário | Prova |
|---|---|
| Primeiro turno | O harness sobe no modelo pedido e responde |
| Continuação | A sessão continua, não recomeça |
| Troca de modelo | Trocar de modelo no meio roda no novo e mantém o fio; voltar também |
| Artefato | O arquivo que a tarefa deve produzir está no registro do turno e aparece para a pessoa |
| Reciclagem | O sandbox é descartado de propósito e a continuação ainda lembra o primeiro turno (handoff de contexto, ver acima) |

Quatro regras decidem cada linha, em código: rodou **na credencial/conexão** escolhida; rodou **o modelo pedido** (substituição é achado,
alias do mesmo modelo não é; casa com o registro do modelo servido no doc 22); **o que aparece é o que foi gravado**; e o **catálogo não
oferece** modelo que o harness não consegue usar (sem opção no seletor que falha ao enviar).

## Decisão 3 · Controle remoto e mobile

### Topologia

```
                          ┌──────────────── Plano de controle WWA+ (cloud) ────────────────┐
                          │ identidade · organizações/funções · registro de ambientes e     │
                          │ dispositivos · políticas · broker do relay · push · auditoria   │
                          └───────┬───────────────────────┬──────────────────────┬─────────┘
                                  │ broker (não carrega   │ push selado          │ API
                                  │ dados)                │ (APNs/FCM)           │
 ┌──────── Clientes ────────┐     │                       │                      │
 │ Mobile (Expo) · Web ·    │◄────┴──── túnel gerenciado / LAN / VPN ──────► ┌───┴──────────────────────┐
 │ Desktop · CLI · MCP      │          (dados direto cliente ↔ ambiente)     │ Ambientes (executam)     │
 │  └─ client-runtime       │                                                │ • host desktop           │
 │     compartilhado        │◄──────────────── API cloud ───────────────────►│ • host headless/gerenc.  │
 └──────────────────────────┘                                                │ • runtime cloud (negócio)│
                                                                             └──────────────────────────┘
```

- **O ambiente é dono da execução e dos dados.** O cliente nunca substitui o sistema de arquivos, as credenciais ou o estado do ambiente pelos seus.
- **O relay é um broker confiável fora do caminho dos dados**: o host abre um túnel de saída; o tráfego HTTP/WebSocket vai direto do
  cliente ao endereço do túnel. Exceção: webhooks com caixa de entrada para hosts dormindo.
- **Rotas múltiplas por ambiente** (relay WWA, LAN, Tailscale/VPN, SSH), com escolha automática da mais rápida que funciona.

### Segurança do acesso remoto

| Controle | Como |
|---|---|
| Identidade | Login WWA+ (auth próprio, ADR 023) no plano de controle; o **ambiente emite as próprias sessões** |
| Sessões com escopo | Escopos como `read`, `conversation:operate`, `approvals:decide`, `queue:operate`, `host:admin`; um pareamento só **estreita** escopos, nunca amplia; os escopos respeitam as funções/roles do usuário na organização |
| Vínculo ao dispositivo | Tokens presos à chave do dispositivo (DPoP); credencial de bootstrap de uso único, inútil sem a chave |
| Aprovação de novos dispositivos | Código curto (10 min) aprovado de um dispositivo já confiável; revogar um dispositivo encerra todas as suas sessões |
| Ações sensíveis no celular | Aprovações de alto risco (pagamento, envio externo, comando destrutivo) exigem biometria |
| Push privado | Conteúdo da notificação selado com a chave do celular; o serviço de push não lê |
| Políticas gerenciadas | A organização limita: modo máximo de permissão, clientes permitidos (ex.: mobile só leitura), acesso remoto liberado ou não |
| Auditoria | Toda ação remota registra usuário, dispositivo, rota e escopo |

### Principal tipado e elevação

- Toda requisição a um host tem um **Principal tipado**: dono local, dispositivo pareado, sessão delegada a outro agente, conta de serviço
  ou usuário da organização via plano de controle. O host não modela vários usuários por conta própria; o multiusuário vem do plano de
  controle (funções, roles, times), como o Agent of Empires separa o daemon de um usuário da camada CityHall.
- **Elevação** para ações sensíveis (instalar plugin, mudar política, liberar acesso remoto, revelar configuração crítica): confirmação forte
  (biometria, passkey ou frase-senha) com validade curta; modo **somente leitura** disponível para quem só acompanha.

### `client-runtime` compartilhado

Um pacote único (`packages/client-runtime`) usado por mobile, web e desktop, com o padrão do t3code:
- **Um dono de reconexão por ambiente** (supervisor com backoff exponencial com jitter; sondar a sessão antes de recriar o socket).
- **Registro de ambientes**: desconexão involuntária mantém projeções em cache; remoção explícita limpa credenciais, cache e rascunhos.
- **Autorização HTTP separada do ciclo de vida do socket**: renovar token não derruba conversa aberta.
- **Outbox de comandos no cliente** com chave de idempotência: o que o usuário fez offline é entregue ao reconectar.
- **Sync por revisão** (`desde a revisão N`) para não perder eventos.
- A plataforma só fornece armazenamento, credenciais, sinais de rede e ciclo de vida; as telas consomem o runtime.

### App mobile (Expo): o que o usuário controla

| Área | Funcionalidades |
|---|---|
| **Ambientes** | Lista de hosts (desktop, headless, gerenciados) e workspaces da cloud, status online, rota em uso |
| **Agentes** | Roster com status (ocioso, trabalhando, esperando aprovação, erro), criar/editar por prompt, trocar modelo e modo de permissão |
| **Conversa** | Mensagens, voz (ditado e chamada), anexos, câmera, ver resposta em streaming, "conversa completa" com ferramentas e raciocínio a um toque |
| **Aprovações** | Caixa única de aprovações de todos os agentes e ambientes; aprovar, negar ou editar com contexto (comando, diff, valor, custo); biometria nas sensíveis; aprovação de sub-agente aparece na conversa do pai |
| **Filas e tarefas** | Ver, pausar, retomar, cancelar, reordenar, reatribuir (Stop/Resume/Reassign) |
| **Rotinas** | Ligar, desligar, rodar agora, ver histórico de execuções |
| **Navegador do agente** | Assistir o navegador do agente em streaming e **assumir** em login/captcha |
| **Arquivos** | Enviar e receber arquivos dos agentes |
| **Agentes de negócio** | Inbox das conversas de clientes (WhatsApp, webchat) com takeover, para agentes da cloud |
| **Controle de emergência** | Parar um agente, todos os agentes de um host ou (admin) da organização |
| **Notificações** | Push quando termina, falha ou pede aprovação/entrada; **Live Activity** (iOS), live updates (Android), widgets |
| **Consumo** | Créditos e custo por agente (com permissão) |

### Outros agentes como clientes (MCP)

O ambiente expõe um **servidor MCP com OAuth** para que agentes externos (Claude Code no terminal, ChatGPT, outros clientes MCP)
leiam agentes e conversas, criem tarefas e acompanhem eventos, com escopos (somente leitura × operar). Nunca expõe aprovações, credenciais
nem exclusão (fronteira também adotada no OpenMausBot). O desenho completo, antecipado para a etapa E2, está no doc [29](29-servidor-mcp.md).

## Estratégia de reaproveitamento do t3code

| Opção | Prós | Contras |
|---|---|---|
| **A. Fork completo** do app | Desktop, web, mobile e remoto prontos em semanas | Produto focado em agentes de código (git, worktrees, PRs); ~33.800 arquivos e release diária; divergência alta |
| **B. Reaproveitar pacotes e seguir a arquitetura** (recomendado) | Ganha o difícil (adaptadores ACP/Codex/Claude, `client-runtime`, padrão de orquestração, relay e auth de ambiente) mantendo o produto WWA+ | Mais trabalho de integração no início |
| **C. Só referência** | Liberdade total | Reimplementar coisas difíceis já resolvidas e testadas |

**Recomendação: B.** Trazer para o monorepo, com atribuição MIT e sem a marca T3, os pacotes de protocolo e provedor
(`effect-acp`, `effect-codex-app-server`, `provider-core`, `provider-acp`, `provider-acp-registry`) e o `client-runtime`, e implementar
o orquestrador e o relay seguindo a arquitetura documentada. Fixar versões e acompanhar o upstream por diffs periódicos.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | `client-runtime` compartilhado · orquestrador com event sourcing no host · relay WWA + pareamento por QR/LAN · sessões com escopo e aprovação de dispositivo · **mobile**: ambientes, roster, conversa, caixa de aprovações, parar agente, push |
| **v0.2** | Filas e rotinas no mobile, streaming do navegador com takeover, Live Activity/widgets, inbox dos agentes de negócio, rotas múltiplas (Tailscale/SSH), servidor MCP com OAuth |
| **v1** | Políticas gerenciadas via MDM, balanceamento de tarefas entre hosts, chamadas de voz, auditoria remota completa |
