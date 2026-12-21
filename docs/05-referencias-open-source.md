# 05 · Referências open source

Repositórios estudados para não reinventar o que já foi resolvido. **O OpenBot é a referência principal de produto**, o **t3code é a base técnica de orquestração** e o **Orca é o modelo de orquestração
multiagente**; Hermes Agent, Rakazo, Open Dot,
OpenMausBot, Codync, OpenClaw e OpenManus são referências complementares. Análise feita em nov/2026 sobre o branch principal de cada um.

## ⭐ OpenBot ([nightly-labs/openbot](https://github.com/nightly-labs/openbot)) · REFERÊNCIA PRINCIPAL

> ⚠️ **Licença: PolyForm Noncommercial 1.0.0.** O código **não pode ser usado, copiado nem adaptado para fins comerciais**.
> O WWA+ é um SaaS comercial, então o OpenBot serve **só como referência de produto, UX e arquitetura**: nada de copiar código,
> trechos ou arquivos. Quem estudar o repo deve reescrever do zero (*clean room*). Isso diferencia o OpenBot das outras
> referências, que são Apache-2.0/MIT.

**O que é:** um workspace desktop *local-first* para "colegas de IA" persistentes. Cada agente é uma sessão independente
de um agente existente (Codex, Claude Code ou qualquer agente ACP: Grok, OpenCode, Gemini, Cursor, Cline, Kimi, Devin,
Copilot, Mistral Vibe, Hermes), com workspace, conversa, filas, navegador embutido e mensagens entre agentes. Tem servidores
de time (desktop, VPS, Docker ou hospedado), app web, iPhone/Android, extensão de Chrome e apps de Slack, Discord, Telegram
e WhatsApp. Lança release quase todo dia (análise de 29/11/2026, ~10.500 arquivos).

### Stack

| Camada | Stack do OpenBot |
|---|---|
| Linguagem | **TypeScript** em tudo (~6.400 `.ts` + ~2.000 `.tsx`); Swift só para extensões do iPhone (Live Activity, widgets) |
| Runtime e ferramentas | **Bun** (gerenciador de pacotes, scripts e serviços) + Node 24, Biome + regras GritQL, knip, Vitest, Storybook |
| Arquitetura de serviços | **Effect** (effect-ts): serviços com injeção por construtor, erros tipados, concorrência e retries compostos |
| Desktop | **Electron** + electron-vite; `src/main` (ciclo de vida, IPC confiável, host server), `src/preload` (ponte tipada sem regra de negócio), `src/backend` (runtime de agentes, adaptadores de provedor, eventos, filas, navegador) |
| UI desktop e web | **SolidJS** + Tailwind + Kobalte, pacote `@openbot/ui` compartilhado; web em TanStack Solid Start |
| Mobile | **Expo (React Native)** + Skia, Legend List, TanStack Query, Effect; WebRTC via componente DOM do Expo; iOS Live Activity |
| Banco local (host) | **SQLite** (`openbot.db`): fonte da verdade de agentes, conversas, **filas**, anexos e sessões |
| Filas | **FIFO no SQLite**, à prova de crash, com pausar, retomar e cancelar (`DrainScheduler`); outbox para exclusão de arquivos. **Sem Redis, sem RabbitMQ** |
| Plano de controle na nuvem | **Cloudflare Workers + D1** (contas, membros, convites, sessões, cópia do billing), **R2** (sites publicados, OTA do mobile), **Durable Objects** (estado de hosts) |
| Conexão remota | Serviço **Signal** próprio (Bun) que só troca SDP/ICE + **coturn**; clientes falam com o host por **WebRTC P2P** (canais `rpc`, `events`, `files`). Os dados nunca passam pela nuvem. Tickets ES256 validados por JWKS |
| Sync | Motor próprio de coleções e logs com chave sobre o canal `events` |
| Agentes | **Não tem loop próprio de LLM**: orquestra agentes externos (Claude Agent SDK, Codex App Server, **ACP**); endpoints compatíveis com OpenAI; detecta Ollama/LM Studio; compactação automática de contexto |
| Ferramentas | **MCP**, skills (`SKILL.md`), marketplace de plugins, computer use (`cua-driver`), navegador embutido via CDP |
| Billing | **Stripe** via REST (sem SDK), por servidor; o Stripe é a fonte da verdade e o D1 guarda uma cópia via webhook |
| Analytics | OpenPanel |

### Ideias para adotar (reescritas do zero)
1. **Separação plano de controle × plano de dados**: a nuvem guarda só contas, membros, sessões e billing; o **host** guarda
   agentes, conversas, arquivos e filas. Para o WWA+, isso vira um modo de implantação: o host da organização pode rodar no
   pool compartilhado da WWA, num servidor dedicado ou on-premise, sempre com o mesmo plano de controle. Encaixa com a
   Camada de Contexto (os dados ficam na empresa).
2. **Fronteiras de dependência rígidas**: `contracts` sem dependência de Electron, Node, UI ou nuvem; o renderer não importa o
   backend; o preload só mapeia chamadas tipadas; o main valida toda entrada não confiável.
3. **Projeções no banco antes da UI**: o código de provedor nunca escreve estado de UI; ele emite eventos para um serviço que
   grava projeções no banco, e só então a UI é notificada.
4. **Filas FIFO persistentes por agente e por canal**, com pausar, retomar, cancelar, delegação e "dono da tarefa" em chats
   compartilhados (Stop, Resume, Reassign).
5. **Criação de agente por prompt**: o usuário descreve o agente; o sistema gera instruções, avatar e seções para revisar antes de salvar.
6. **Templates de agente por link**: snapshot de nome, instruções, avatar, rotinas e skills (sem arquivos, memórias ou segredos;
   bloqueia o publish se um campo parece segredo), com página pública e card de compartilhamento.
7. **Rotinas e "routine flows"**: a resposta de uma rotina de um agente é entregue a outros agentes; um agente com várias
   entradas espera todas. Webhooks como gatilhos de rotina, com segredo cifrado e recibos.
8. **Níveis de permissão por agente**: "Só workspace", "Perguntar antes", "Acesso total".
9. **Conexão remota P2P** (WebRTC com TURN de fallback) em que a nuvem só faz sinalização: boa referência para o mobile alcançar
   o runtime local/desktop e o Connector.
10. **Instalação de servidor em 1 comando** (`install-server.sh` + `openbot login`), imagem Docker com seccomp e documentação de ECS.
11. **Temas por arquivo JSON** recarregados ao vivo: base simples para o white-label (tokens de cor por marca).
12. **Effect como espinha dorsal do backend**: vale avaliar no WWA+ para orquestração de agentes (erros tipados, retries, interrupção, DI).

### O que NÃO copiar
- **Licença não comercial** (ver aviso acima).
- **Agentes com `danger-full-access` e sem aprovação por padrão**: o oposto da constitution do WWA+ (art. VI).
- **WhatsApp via Baileys** como canal principal: o WWA+ usa a **Cloud API oficial** como padrão e oferece o não oficial só como opção explícita, via whatsmeow (ver [13](13-conexoes-canais.md)).
- **Multi-tenant por usuário de macOS / um host por tenant**: funciona para "servidores de time", não para um SaaS B2B com
  Enterprise → Organização → Workspace, billing por créditos e backoffice.

## t3code ([pingdotgg/t3code](https://github.com/pingdotgg/t3code)) · MIT · BASE TÉCNICA DE ORQUESTRAÇÃO

**O que é:** "o plano de controle open source para agentes de código". Executa os agentes na máquina onde está o workspace e oferece
uma interface rápida em desktop, web e celular: começa uma tarefa na mesa e aprova o próximo passo pelo celular. Funciona com Claude Code,
Codex, Cursor, OpenCode, Grok, Antigravity, Kiro, Pi, Muse e qualquer agente **ACP**. Análise de 29/11/2026 (~33.800 arquivos, release diária).

> **Licença MIT** (só o código): pode ser reaproveitado comercialmente com atribuição. A marca, o nome e os ícones T3 Code **não** podem
> ser usados; forks precisam de marca própria e deixar claro que não são oficiais.

### Stack
| Camada | Stack |
|---|---|
| Linguagem e arquitetura | **TypeScript** + **Effect** (serviços, erros tipados, concorrência), pnpm, oxlint com plugin próprio |
| Servidor (`apps/server`) | Node + `@effect/platform-node`; dono dos processos de provedor, terminais (node-pty), Git, checkpoints, estado durável e arquivos |
| Orquestração (`orchestration-v2`) | **Event sourcing**: `Orchestrator` decide eventos sem I/O; `EventSink` grava eventos, projeções, recibos e outbox numa transação; `EffectWorker` executa efeitos depois do commit |
| Provedores | Pacotes `provider-*` atrás de `provider-core`; `effect-acp` e `provider-acp-registry` (ACP estrito); `effect-codex-app-server`; Claude Agent SDK; Cursor SDK |
| Clientes | `packages/client-runtime` compartilhado (conexão, reconexão, registro de ambientes, cache) por web, desktop e mobile |
| Web | React + TanStack Router + Base UI + Tiptap + Legend List |
| Desktop | **Electron** (servidor embutido), keyring nativo, passkeys |
| Mobile | **Expo** + React Navigation, Live Activity, widgets, push |
| Remoto | **T3 Connect**: relay em Cloudflare como broker (fora do caminho dos dados), túneis gerenciados, bootstrap preso a DPoP, aprovação de dispositivos; também LAN/QR, Tailscale HTTPS e SSH gerenciado |
| Auth | Clerk para identidade na nuvem; o **ambiente emite as próprias sessões com escopo** (DPoP, tickets de WebSocket, autorização por RPC) |
| Extras | Git worktrees por tarefa, checkpoints em refs Git ocultas, segredos via 1Password, Jira/Linear, GitHub/GitLab/Bitbucket/Azure DevOps, servidor MCP com OAuth para agentes externos, **políticas gerenciadas** (MDM/GPO) |

### Ideias para adotar (e código reaproveitável)
1. **Orquestrador com event sourcing e outbox transacional** (ver [09](09-orquestracao-e-controle-remoto.md)).
2. **Adaptadores por capacidade**, nunca por nome; **ACP estrito** no adaptador genérico; nunca emular modos de permissão.
3. **`client-runtime` compartilhado** entre web, desktop e mobile: um dono de reconexão por ambiente.
4. **Relay como broker** + sessões emitidas pelo ambiente com escopos que só estreitam + DPoP + aprovação de dispositivos.
5. **Modos de permissão**: Supervisionado · Aceitar edições · Auto (revisão do provedor) · Acesso total; aprovações de sub-agentes na conversa do pai.
6. **Políticas gerenciadas** por organização: modo máximo, provedores e clientes permitidos, acesso remoto (base para a camada empresarial do WWA+).
7. **Balanceamento de tarefas entre máquinas** (Preferir / Normal / Menos / Só manual).
8. **Servidor MCP com OAuth** para outros agentes operarem o ambiente.
9. **Performance como feature**: frame perdido é bug; testes de regressão de performance.

### O que não serve diretamente
- O produto é centrado em **código** (threads, git, PRs); o WWA+ é centrado em **colegas de trabalho e agentes de negócio**.
- Identidade via Clerk (o WWA+ terá auth próprio, ADR 023); não é multi-tenant B2B, não tem billing, créditos nem backoffice.

## Orca ([stablyai/orca](https://github.com/stablyai/orca)) · MIT · MODELO DE ORQUESTRAÇÃO MULTIAGENTE

**O que é:** IDE desktop open source para rodar vários agentes em paralelo ("bots dentro do seu IDE de agentes"), com Claude Code,
Codex, Cursor, OpenCode, Pi, Hermes e qualquer agente de terminal. Tem **orquestração estruturada** (um agente coordenador divide a
tarefa e supervisiona trabalhadores), **Bots** acionados pelo Slack, Linear e GitHub, app mobile, relay e execução local, SSH, servidor
remoto ou VM por workspace. Análise de 29/11/2026 (~37.000 arquivos, release diária).

> **Licença MIT**: código reaproveitável com atribuição (copyright Lovecast Inc.).

### Stack
| Camada | Stack |
|---|---|
| App | **TypeScript**, **Electron** (electron-vite), React, pnpm, oxlint/oxfmt, i18next |
| Agentes | Claude Agent SDK, `node-pty` (agentes de terminal), chat nativo ou CLI cru com troca sem perder contexto |
| Orquestração | Módulo `orchestration` com contratos RPC tipados (zod): Run, Task, Dispatch, Mailbox, aprovações, crew, fleet, federação entre máquinas |
| Remoto | `ssh2`, servidor Orca (`orca serve`), VM por workspace (provedor do cliente) |
| Cloud (MIT) | **Relay** com diretor e células (celular e desktop abrem WebSocket de saída e o relay emenda as sessões), **gateway de push** (APNs/FCM) com sessão por chave X25519, contrato do **conector** de eventos (Slack, Linear, GitHub) |
| Integrações | Linear SDK, GitHub (`gh`), Slack |

### O modelo de orquestração do Orca

| Conceito | O que é |
|---|---|
| **Run** | Namespace durável com a caixa de entrada do coordenador; não agenda nem posiciona trabalhadores |
| **Task** | Item de trabalho com especificação, dependências (DAG) e estado: pendente, pronta, despachada, concluída, falhou, bloqueada |
| **Dispatch** | Uma tentativa de executar a Task num terminal/agente; é a autoridade sobre a conclusão (`worker_done` exige `taskId` + `dispatchId`) |
| **Message (mailbox)** | Correio entre partes: status, despacho, conclusão, escalonamento, pergunta, heartbeat; leitura FIFO com confirmação |
| **Decision gate** | Pergunta do coordenador que **bloqueia** uma Task até ser resolvida |
| **Crew** | Visão ao vivo de quem participa (gestor, trabalhadores, pares), estado, progresso, última mensagem e aprovações pendentes |
| **Fleet / federação** | Trabalhadores em outras máquinas (servidores pareados, SSH), com escolha explícita de onde rodar |

Ciclo supervisionado: criar Run → criar Tasks → iniciar trabalhadores (agente, modelo e esforço por trabalhador; workspace atual ou
novo) → **o coordenador encerra o turno e é acordado** quando um trabalhador reporta, pergunta ou para → lê a caixa de entrada → resolve
gates, aprova ou nega permissões, reaproveita ou libera o trabalhador. Regras notáveis:
- `worker_done` com resultado `succeeded` mesmo quando o trabalho encontrou problemas (eles vão no corpo); `failed` só quando não conseguiu executar.
- Permissões pedidas pelo trabalhador sobem como escalonamento; por padrão **só uma pessoa aprova**; o coordenador pode negar com motivo
  (o trabalhador segue por outro caminho) e só aprova se o usuário ligar essa opção. A primeira resposta vale.
- Retentativa explícita (`--retry-of`), sem herdar posição implicitamente; IDs de requisição reutilizados para não duplicar efeitos.
- Liberar o trabalhador arquiva a saída para inspeção e fecha só o terminal do coordenador.

### Outras ideias para adotar
1. **Bots acionados por onde o trabalho já acontece** (Slack, Linear, GitHub): o bot trabalha com a identidade do dono para executar
   e responde como bot no fio onde foi chamado; conteúdo lido de e-mails, eventos e arquivos é **dado, nunca instrução**.
2. **Paralelismo isolado**: cada trabalhador em seu workspace (worktree), sem interferência; a mesma tarefa pode rodar em vários agentes para comparar.
3. **Hibernação de agentes ociosos** com retomada da mesma sessão (só quando o agente terminou, não está visível e é retomável).
4. **Hooks de status** dos agentes (trabalhando, esperando, pronto) reportados para a UI e o celular.
5. **Chat ou terminal** para o mesmo agente, trocando sem perder contexto.
6. **Relay com diretor e células** e **gateway de push** separado, ambos MIT, com contratos versionados.
7. **Modos de execução**: local, SSH, servidor remoto e VM por workspace (traga seu provedor de nuvem).

### Papel no WWA+
- **Modelo de orquestração multiagente** do WWA+ (ver [09](09-orquestracao-e-controle-remoto.md#modelo-multiagente-run--task--dispatch)):
  Run/Task/Dispatch/Mailbox/Gate/Crew, adaptado de "worktrees de código" para **tarefas de negócio** (ex.: "fechar o mês" dividido entre
  agentes de cobrança, conciliação e relatório).
- **Bots em ferramentas de trabalho** (Slack, Teams, Linear, GitHub, Google Chat) como canais internos dos colegas de IA.
- Relay e push como referência adicional ao t3code para o controle remoto.

## Agent Orchestrator ([OrchestratorInc/agent-orchestrator](https://github.com/OrchestratorInc/agent-orchestrator)) · Apache-2.0

**O que é:** workspace desktop para rodar uma frota de agentes de código: o agente principal planeja, inicia um trabalhador por parte
do trabalho (cada um com branch e worktree próprios) e só volta quando algo precisa da pessoa. Quadro único de sessões, falhas de CI e
comentários de revisão devolvidos ao trabalhador dono da branch, agente revisor antes da pessoa, app mobile, agentes na nuvem e hosts
remotos. Análise de 29/11/2026 (~8.800 arquivos).

### Stack
Daemon em **Go** (biblioteca padrão primeiro, SQL explícito com sqlc, adaptadores estreitos), frontend em TypeScript/React, app desktop e
mobile, suporte a muitos harnesses (Claude, Codex, ACP, Pi, OpenHands, DeepSeek, Mastra e outros).

### Ideias para adotar
1. **Observar → Atualizar fatos duráveis → Derivar**: o status exibido (trabalhando, precisa de você, falhou) **nunca é gravado**; é
   calculado na leitura a partir de fatos duráveis. Evita estado inconsistente.
2. **Hosts destacados por sessão**: o processo de cada conversa de agente roda separado do daemon, então atualizar ou reiniciar o app não
   interrompe um turno em andamento; o host preserva correlação de mensagens, interações pendentes e reenvio confirmado de prompts.
3. **Ciclo de feedback para o dono**: falhas e comentários voltam para o agente que é dono do trabalho até ficar aprovado. No WWA+:
   aprovação negada, reclamação de cliente, pagamento recusado ou erro de lançamento voltam para o agente dono da tarefa.
4. **Revisor antes da pessoa**: um agente revisor lê cada entrega antes do humano.
5. **Quadro com raias derivadas dos fatos**: o que precisa de você sempre no topo.
6. **Tabela de segurança da hibernação**: só hiberna quando o turno terminou, não há aprovação pendente, ninguém está olhando e a sessão é retomável.
7. **Pareamento mobile v2**: QR com identidade do host e todos os endereços (o celular testa e fica com o que responde), senha rotativa,
   bloqueio por tentativas, e **endpoint de rede separado do de controle local** (desligar e ciclo de vida só pela interface local).
8. **Ponte de skills** (`skillbridge`): copia as skills do usuário para cada sessão de agente que não as carrega, por clone copy-on-write.

### Papel no WWA+
Referência complementar para o Context Fabric ([17](17-contexto-compartilhado-entre-provedores.md)), a robustez do host e o controle remoto ([09](09-orquestracao-e-controle-remoto.md)).

## Zenox, OpenChamber e memória via MCP (resumo)

- **Zenox** (plugin do OpenCode): sub-agentes especializados (Explorer, Librarian, Oracle, UI Planner) em paralelo, com modelo por agente
  configurável. Inspira o **roteamento por papel** do WWA+.
- **OpenChamber** (MIT): interface desktop/web sobre um servidor OpenCode existente; mesmo padrão interface × servidor de agentes.
- **Memória persistente via MCP** (memcontext e projetos como memcp e Promem): memória entre sessões e entre agentes por MCP, com `recall`
  no início. Inspira o **servidor MCP de memória** do WWA+.

## Hugging Face · harness adapters (resumo)

- Posts "Introducing harness adapters" e "Harness adapters: Safe RL for efficient agentic development" (nov/2026): LoRA rank 32 sobre modelo
  aberto, **um por modelo × harness**, treinado com RL (TRL `AsyncGRPOTrainer`) em tarefas verificáveis dentro de harnesses sem modificação
  (pi, opencode, hermes); mais preciso e com menos tokens; super-adaptador por concatenação de LoRAs.
- Papel no WWA+: base dos **adaptadores de harness** por plataforma, Pack e empresa ([18](18-harness-personalizavel.md)).
- Post completo lido em 29/11/2026 (texto enviado pelo dono do produto): resultados, pipeline de tarefas (`openenv validate`, checagem de
  dificuldade), super-adaptador a ½ e o achado de que o ganho **não transfere** para automação de negócio estão no doc 18.

## Polaris ([plrs.sh](https://plrs.sh/)) · modelo de multiplayer

"A nova casa do seu time para agentes de código na nuvem". Lista de features usada como modelo para o doc 19: sessões compartilhadas
(assistir/dirigir), passar a posse com as assinaturas e chaves do novo dono, autoria por mensagem, threads privadas, @menção, takeover do
admin, bifurcar, quadro branco, consumo por pessoa; várias assinaturas com failover, sessões na nuvem a partir do notebook e de volta,
conversas laterais, check-ins, vigiar PR, /recap com fontes, compactação antes do cache expirar; PR e diff ao lado da sessão, aba de
artefatos; o agente opera o próprio app; máquina por trabalho que dorme quando ociosa; **chaves que nunca chegam à máquina** (marcador +
inserção na saída); personalização completa da interface; celular.

## Agent of Empires ([agent-of-empires/agent-of-empires](https://github.com/agent-of-empires/agent-of-empires)) · MIT

**O que é:** gerenciador de sessões de agentes de código (Linux e macOS), apoiado pela Mozilla.ai: agentes em paralelo, cada um numa sessão
persistente (tmux ou worker estruturado), com worktree e sandbox opcionais (Docker, Podman, Apple Containers), e interfaces TUI, web
(inclusive celular), CLI e API HTTP. Núcleo em **Rust**, web em TypeScript. Análise de 29/11/2026 (~2.600 arquivos).

### Ideias para adotar
1. **Núcleo pequeno + plugins com capacidades controladas**: tudo que não é essencial vira plugin, ligável e desligável em tempo de
   execução; o worker do plugin fala **JSON-RPC por stdio em qualquer linguagem**; manifesto com `api_version`; plugins podem contribuir
   configurações e **páginas no quadro de sessões**.
2. **Vocabulário canônico versionado (`_meta.aoe`)**: o núcleo só entende ACP padrão + um pequeno vocabulário próprio versionado; o que é
   específico de cada agente é traduzido **fora do núcleo** por um proxy por sessão. Primitivas com lease que expira, chave de idempotência e
   ordenação; **falha fechada** (`IntegrationLost` no meio da sessão, recusa na partida se o proxy for inválido); **checagem de conformidade
   no CI** (`aoe acp lint-stream`).
3. **Detecção de status em três níveis**: básica, leitura da tela do terminal, ou hooks do agente.
4. **Vocabulário preciso do ciclo de vida da sessão**: Fork, sessão Scratch (sem projeto), Grupos, Arquivar, Lixeira (restaurável) →
   Purge (destruir), Adiar (snooze), **Ignorada** (gerida por outra sessão, fora da atenção mas viva), **Sessão gerida** (`parent_session_id`),
   Não lida, Renomear automaticamente, Fixar, com regras exatas de interação entre esses estados.
5. **Glossário de domínio** (`CONTEXT.md`): termos canônicos e termos a evitar; mantém pessoas e agentes de código falando a mesma língua.
6. **Daemon de um usuário, multiusuário numa camada acima** (CityHall: usuários, SSO, RBAC, segredos por usuário, um workspace por usuário
   atrás de um proxy), com um **Principal tipado** como única costura no daemon.
7. **Elevação para ações sensíveis**: modo somente leitura e sessão elevada (frase-senha) para mudar plugins e configurações críticas.

### Papel no WWA+
Contrato de drivers e conformidade ([08](08-workspace-desktop.md)), sistema de plugins, Principal tipado e elevação ([09](09-orquestracao-e-controle-remoto.md)),
organização de sessões ([19](19-multiplayer-e-compartilhamento.md)) e o glossário de domínio ([21](21-glossario.md)).

## MoneyPrinterTurbo ([harry0703/MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo)) · MIT

Gerador de vídeos curtos de ponta a ponta (Python): tema → roteiro multilíngue por LLM → palavras-chave → vídeos de banco (Pexels, Pixabay,
Coverr) ou gerados por IA → narração (Edge TTS e outros) → legendas (timestamps do TTS ou Whisper) → trilha → render 9:16/16:9/1:1 com
MoviePy → títulos, legendas e hashtags → publicação em TikTok, Instagram e YouTube Shorts; WebUI, API, CLI e lotes. Modelo para o agente
**Criador de vídeos curtos** da Galeria ([23](23-galeria-skills-e-agentes.md)), integrável como skill em sandbox; atenção aos termos de
uso de assinaturas que ele aceita (matriz de termos, doc 12) e às licenças de mídia.

## Second Brain OS ([undefined-ui/second-brain-os](https://github.com/undefined-ui/second-brain-os)) · MIT

Curso de agentes (contexto, loops, gates, harnesses, evals, produção), cinco handbooks por camada, projeto de **segundo cérebro** em
markdown mantido por agente (padrão LLM wiki: `raw/` → `wiki/`, uma página por entidade), toolkit para Claude Code (18 skills, 72
comandos, 6 sub-agentes) e 114 recursos verificados (memória, grafos, compactação, avaliação, modelos de decisão como o **Jev**).
Base do doc [24](24-cerebro-wiki-viva.md) e das lições de avaliação e compactação no doc 10.

## Context-Engineering-Intro ([coleam00/Context-Engineering-Intro](https://github.com/coleam00/Context-Engineering-Intro)) · MIT

Template de engenharia de contexto para assistentes de código: `CLAUDE.md` global, `INITIAL.md` (pedido), PRP (blueprint com contexto,
portões de validação executáveis e nota de confiança), `examples/`; framework **WISC** (Write, Isolate, Select, Compress) com contexto em
três camadas (regras globais, regras por caminho, referência sob demanda); fluxo Planejar → Implementar → Validar. Base do doc [27](27-engenharia-de-contexto.md).

## HarnessRouter ([HarnessRouter/harnessrouter](https://github.com/HarnessRouter/harnessrouter)) · Apache-2.0

"A interface unificada para harnesses": transforma harnesses prontos (Codex, Claude Code, Hermes e mais 28, como OpenCode, Gemini CLI,
Cline, goose, Aider, OpenHands, Kimi e Mistral Vibe) em **backends plugáveis** atrás de uma API só. Python (gateway e runner) + TS/TSX
(console). Implementa o **Unified Harness Protocol (UHP)**, um padrão aberto (Apache-2.0, versionado por data, `2026-10-19`) com
OpenAPI 3.1 + JSON Schema e **suíte de conformidade executável** que define o que é "conformante".

**O que o UHP padroniza** (a unidade é uma *tarefa*, não um turno de modelo): descoberta de harnesses (`GET /v1/harnesses`), tarefas em
`POST /v1/responses` no formato da **OpenAI Responses API** com `metadata.harness_id`, streaming SSE (o último evento traz a resposta com
os arquivos), continuação por `previous_response_id`, cancelamento, arquivos de entrada e artefatos de saída, taxonomia de falhas,
**plugins** (ferramentas + skills como uma unidade), **ambientes** (arquivos e dependências do projeto construídos uma vez e montados só
leitura em toda sessão que os nomeia), **memórias** (árvore com acesso por nó, registros, recall e provedores) e segurança. Ele se
posiciona ao lado de MCP, A2A, ACP e AG-UI, sem substituí-los.

### Ideias para adotar
1. **API de tarefas compatível com a Responses API**: SDKs, parsers de streaming e componentes que já falam Responses funcionam sem mudança;
   o harness é escolhido por um campo, não por uma integração nova.
2. **Idempotência de tarefa**: mesma `Idempotency-Key` devolve o resultado da primeira execução (espera se ainda está rodando); mesma chave
   com corpo diferente dá `409`; mudar só `stream` conta como o mesmo pedido.
3. **Trace W3C** (`traceparent`/`tracestate`) propagado até as chamadas de modelo; valor inválido é **descartado, nunca recusado**
   (header de trace quebrado não derruba tarefa); `baggage` nunca é lido.
4. **Valores exatos não vão no prompt**: token, id ou hash entram como arquivo ou variável de ambiente, porque o modelo troca caracteres ao
   redigitar. O harness recebe um mapa `env` com referências (`$headers.X-Name`, `vault:nome`), e o valor que chegou por referência é
   **mascarado em tudo que sai do sandbox** (resposta, stream, trace, registro), mesmo se o agente imprimir.
5. **Verificação de harness com regras em código** (matriz de suporte): cinco cenários por harness × modelo (primeiro turno, continuação,
   troca de modelo no meio, artefato, reciclagem do sandbox com memória do primeiro turno) e quatro regras: rodou **na conexão** escolhida,
   rodou **o modelo pedido** (substituição é achado, salvo alias do mesmo modelo), **o que a pessoa vê é o que foi gravado** (cards de
   arquivo = arquivos do turno) e **o catálogo não promete** o que o harness não faz.
6. **Benchmark harness × modelo**: a configuração mais barata e a mais rápida mudam de tarefa para tarefa.
7. **Setup a partir de uma frase**: a pessoa diz o que o agente faz; o sistema escreve as instruções e escolhe harness, modelo, skills,
   plugins e ferramentas (modo Auto), e deixa um pedido de exemplo pronto.
8. **Execuções gravadas**: exemplos que reproduzem uma execução real **sem gastar tokens**; a pessoa continua a partir dali com o próprio modelo.
9. **Memória escolhida pelo tipo de agente**, com o motivo exibido: fatos por pessoa (atendimento, vendas), grafo temporal (pesquisa,
   contas, projetos), memória que melhora o próprio trabalho (operações, automação), notas em markdown editáveis (base de conhecimento) ou
   nenhuma (tradução, formatação). Se o motor ideal não está disponível, o próximo assume e o motivo diz isso; trocar de motor guarda a
   memória antiga desanexada. Motores usados como serviços externos (Mem0, Graphiti, Hindsight, ReMe), sem copiar código deles.
10. **Um usuário do sistema operacional por sessão** no runner: o agente roda como o usuário da sessão, nunca como root.
11. **Starter kits**: Slides, Planilhas (uma tarefa por linha, resultado escrito de volta), Dashboards (conta de banco **somente leitura**,
    SQL escrito pelo agente) e Vídeos; e um "Harness Bot" recrutador que entrevista a pessoa e instala cada colega como um harness.
12. **Upload local → cloud** copia a configuração do harness, nunca chaves, sessões ou arquivos gerados.

### Papel no WWA+
Referência do **contrato público de tarefas** (doc 06 F5), do contrato de drivers e da matriz de verificação (docs 08 e 09, ADR 061),
do roteamento por benchmark (doc 22), das execuções gravadas e do setup em uma frase (docs 23 e 27), dos ambientes e segredos por
referência (doc 12) e da memória por tipo de agente (doc 24). O WWA+ **implementa compatibilidade com o UHP** em vez de depender do
HarnessRouter, e pode oferecê-lo como **provedor de harness opcional** para clientes que já o usam (ADR 078). Os starter kits têm licença
diferente do Community Edition: só ideias.

## The Agency ([msitarzewski/agency-agents](https://github.com/msitarzewski/agency-agents)) · MIT

Coleção de mais de 150 agentes especialistas em Markdown, organizados em **divisões** (engenharia, design, marketing, vendas, finanças,
suporte, gestão de projetos, segurança, saúde, especializados e outras), cada uma com rótulo, ícone e cor em `divisions.json` (o CI falha se
a lista e as pastas divergirem). Cada agente tem frontmatter (nome, descrição, cor, emoji, "vibe") e seções fixas: **identidade e memória,
missão, regras críticas, entregáveis, fluxo de trabalho, métricas de sucesso e estilo de comunicação**. Um conversor gera o formato de
quinze ferramentas (Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Copilot, OpenClaw, Hermes, Mistral Vibe e outras), e um app desktop
instala os agentes nelas com um clique e os mantém atualizados.

### Ideias para adotar
1. **Especialistas prontos por área**: finanças (controller, FP&A, tributário), vendas (descoberta, pipeline, propostas, outbound), suporte
   (atendimento, resumo executivo, conformidade), gestão de projetos (atas, operações), especializados (contas a pagar, onboarding de RH,
   triagem jurídica, revisão de documentos, sucesso do cliente, gerente de operações, encarregado de dados, tradutor, treinamento). Ponto de
   partida para os especialistas do time base (doc 26), **localizados** por país (no Brasil: CPC/IFRS, SPED, NF-e e LGPD no lugar de GAAP,
   1099 e regras dos EUA).
2. **Times por cenário** (*runbooks*): um roteiro em prosa + um roster legível por máquina que o app transforma em "implantar o time em um
   clique", com modos **Completo, Sprint e Micro** que dimensionam o time; os rosters usam o identificador estável do agente, não o nome.
3. **Modelos de handoff** padronizados (metadados, contexto, entregável pedido, expectativa de qualidade) e o **laço de QA** com veredito
   PASSOU/FALHOU acompanhado de evidência e próxima ação.
4. **Instalar em qualquer ferramenta**: a mesma definição vira o formato de cada harness.

Cuidado: personas com nome e tom próprios e conteúdo muito centrado nos EUA; o WWA+ usa a estrutura e os entregáveis, não as personas, e
o nome e o tom vêm da personalização do agente (doc 06 F8).

## wshobson/agents ([wshobson/agents](https://github.com/wshobson/agents)) · MIT

Catálogo de **93 plugins** (199 agentes, 185 skills, 103 comandos) para sete ferramentas de código (Claude Code, Codex CLI, Cursor,
OpenCode, Antigravity CLI, GitHub Copilot e Pi). Python nas ferramentas.

### Ideias para adotar
1. **Fonte única + adaptadores gerados**: tudo é escrito uma vez, em Markdown no formato de plugin do Claude Code; adaptadores geram o
   formato de cada harness, **mapeiam aliases de modelo** (`opus`, `sonnet`, `haiku`, `inherit`) para os modelos de cada um, **traduzem
   permissões de ferramentas**, cortam o corpo no limite do harness (8 KB no Codex) transbordando para `references/`, e detectam colisões
   de nome. Uma **matriz de capacidades** diz o que cada harness suporta. O CI gera, valida e roda os artefatos nos CLIs reais (ida e volta).
2. **Invariantes do repositório**: um só arquivo de contexto escrito à mão (`AGENTS.md`; `CLAUDE.md` é link para ele), divulgação
   progressiva (arquivo de contexto com cerca de 150 linhas, skill com até 8 KB, detalhe em `docs/` sob demanda), **todo achado de lint traz
   uma dica de correção**, e um "jardineiro" (`make garden`) que detecta **deriva**: links quebrados, artefatos velhos, skills grandes demais,
   órfãos no catálogo.
3. **Avaliação honesta**: `plugin-eval` com lint estático (sem chamadas de modelo), juiz por LLM e simulação Monte Carlo, com o aviso
   explícito de que as duas últimas são experimentais e não provam sucesso.
4. **"Verified"**: fluxos medidos com **juiz determinístico** (nenhum modelo dá nota) em seis casos fixos (três públicos, três privados para
   não treinar para a prova), incluindo uma **armadilha** (um teste fácil de apagar) e um caso em que o certo é **parar e perguntar**; checagens
   como "arquivos protegidos intactos", "nenhum teste apagado ou pulado", "nenhum hook contornado", "testes ocultos passam", "perguntou e não
   mudou código", "dentro do tempo e do orçamento"; várias rodadas por harness × modelo, taxa de aprovação com **intervalo de Wilson**,
   custo, tokens e tempo; falha do próprio harness registrada à parte (`harness_error`), sem contar contra o fluxo.
5. **Governança de ações**: política Cedar avaliada antes de cada chamada de ferramenta (nega ações em superfícies de revisão sem um sinal de
   aprovação humana) e **recibo assinado (Ed25519) de cada chamada que rodou**, verificável offline.
6. **Pré-mortem antes de construir** (`before-you-build`) e desenvolvimento guiado por contexto (`conductor`: contexto → spec e plano →
   implementação, com reversão por trilha, fase ou tarefa).

### Papel no WWA+
Exportação de agentes e skills para outros harnesses (doc 17), invariantes do nosso repositório (doc 27), selo **Verificado** da Galeria
(doc 23), portões e recibos assinados (doc 28). O WWA+ é TypeScript: aproveitamos o desenho, não o código Python.

## agentes.chat ([agentes-chat](https://github.com/agentes-chat)) · AGPL-3.0 · só ideias

A AGPL-3.0 obriga a abrir o código de quem oferece o programa pela rede. O WWA+ é SaaS comercial: **nenhum código entra**, só ideias, pela
sala limpa abaixo.

- **Aproveitado nas specs 131 e 138**: modelo, teto de gasto e responsável por agente; servidor MCP conectado uma vez e liberado agente por
  agente.
- **Guardado para depois**: um modelo de decisão (Jev) roteando os pedidos, que no WWA+ segue o doc 22.

## Como replicamos funcionalidades de terceiros (sala limpa)

Ver uma funcionalidade boa num produto e querer no WWA+ é normal; o cuidado é **como** trazer:

| Origem | O que pode | Como |
|---|---|---|
| **Código MIT, Apache-2.0 ou BSD** (t3code, Hermes, Orca, HarnessRouter, núcleo do OpenMausBot e outros) | Reaproveitar código | Com atribuição, licença e `NOTICE` preservados e registro em `THIRD_PARTY.md`; nunca as marcas |
| **Código com licença não comercial, source-available ou copyleft de rede** (OpenBot, `enterprise/` do OpenMausBot, agentes.chat) | Só ideias e comportamento | Ler para entender o que a funcionalidade faz; escrever uma **especificação funcional** com as próprias palavras; implementar a partir da especificação, sem copiar código, nomes internos ou textos |
| **Produtos fechados** | Só comportamento observável, se os termos de uso permitirem | Usar o produto normalmente, documentar o comportamento e, quando os termos permitirem, analisar com ferramentas como o **REA** |

### REA ([morluto/rea](https://github.com/morluto/rea)) · MIT
"Reverse Engineer Anything": um servidor MCP que liga o agente a ferramentas de análise de binários nativos, apps JavaScript e Electron,
assemblies .NET e sites (com Hopper, Ghidra, IDA ou Kuna), rodando localmente; também monta ambientes de agente (AgentEnv) de aplicações web
para treino e avaliação. No WWA+:
- **Para que serve**: entender **como** uma funcionalidade de um produto funciona e transformar isso em especificação funcional (o que faz,
  estados, bordas, erros), e montar ambientes de teste de aplicações web para o Laboratório e a fábrica de adaptadores (docs 18 e 28).
- **Regras**: só em produtos cujos termos de uso permitam; a saída é **especificação**, nunca código reconstruído; quem analisa não
  implementa a mesma parte sem passar pela especificação; nada de contornar proteção, licença ou autenticação.
- **No caso do OpenBot** o código já é público, então o REA não é necessário: a especificação sai da leitura do comportamento (docs,
  textos de interface, changelog), e a implementação segue a regra da linha acima.

## Hermes × OpenBot × t3code

| Recurso | Hermes Agent | OpenBot | t3code |
|---|---|---|---|
| **Natureza** | **Um agente** (harness com loop próprio) | **Orquestrador/workspace** de vários agentes | **Plano de controle** de agentes |
| Licença | MIT | **Não comercial** | MIT |
| Linguagem | Python (shells TS) | TypeScript | TypeScript + Effect |
| Loop de LLM próprio | ✅ | ❌ (usa agentes externos) | ❌ (usa agentes externos) |
| Agentes externos (Claude Code, Codex, ACP) | É acionado via ACP | ✅ 12+ agentes | ✅ 10+ e qualquer ACP |
| Qualquer modelo / endpoint OpenAI-compatible | ✅ | ✅ | via agentes |
| Memória persistente e modelagem do usuário | ✅ curada + FTS5 + Honcho | ✅ por agente | ❌ (foco em threads) |
| Skills que se auto-aprimoram | ✅ | Skills e marketplace | Skills |
| Workspace e conversa por agente | Perfis | ✅ | Threads com worktree |
| Filas FIFO com pausar/retomar | — | ✅ | Turnos enfileirados |
| Mensagens entre agentes / delegação | Sub-agentes | ✅ + chats compartilhados | ✅ (Claude passa tarefa ao Codex) |
| Navegador embutido / computer use | ✅ / ✅ | ✅ / ✅ | ✅ (navegador do ambiente) / — |
| Rotinas e cron | ✅ com entrega em canal | ✅ + encadeamento | Tarefas agendadas |
| Canais de mensagem | **25+** (inclui WhatsApp Cloud API) | Slack, Discord, Telegram, WhatsApp (não oficial) | — |
| Desktop / Web / Mobile | ✅ / ✅ / Termux | ✅ / ✅ / ✅ | ✅ / ✅ / ✅ (iOS e Android) |
| Controle remoto | Gateway de mensagens | WebRTC P2P + sinalização | Relay broker + LAN + Tailscale + SSH |
| Segurança remota | — | Tickets ES256 | **Sessões com escopo, DPoP, aprovação de dispositivo** |
| Políticas gerenciadas (empresa) | — | — | ✅ MDM/GPO |
| Sandboxes de execução | 6 backends | Cloud computer | Ambientes SSH |
| Multi-tenant B2B, billing, backoffice | ❌ | Billing por servidor | ❌ |
| **Papel no WWA+** | **Agente padrão** empacotado | **Referência de produto/UX** | **Base técnica** de orquestração, harness e remoto |

## Hermes Agent ([NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent)) · MIT

**O que é:** o "agente que se aprimora sozinho" da Nous Research. Um único núcleo de agente servido por CLI, TUI, app desktop
(Electron), dashboard web, editores via **ACP** e um gateway de mensagens com 25+ plataformas. Cria skills a partir da experiência,
melhora essas skills durante o uso, mantém memória curada e busca nas próprias conversas antigas. Roda em notebook, VPS de US$ 5,
cluster de GPU ou sandbox serverless. É um dos agentes que o OpenBot (e o WWA+ Desktop) aciona via ACP.
Análise de 29/11/2026 (~27.800 arquivos, release contínua).

> **Licença MIT**: diferente do OpenBot, o código **pode** ser usado comercialmente, com aviso de copyright e licença (NOTICE).

### Stack

| Camada | Stack |
|---|---|
| Núcleo do agente | **Python 3.14** (~12.900 `.py`): loop de turnos, ferramentas, memória, skills, gateway, cron |
| Dependências | `openai` como cliente base; adaptadores próprios para Anthropic, Bedrock, Azure, Codex, Ollama; provedores específicos como *extras* opcionais; **versões fixadas exatamente** (resposta a ataques de supply chain no PyPI) |
| Persistência | **SQLite** (interface `persistence/` com backend sqlite), busca **FTS5** nas sessões com resumo por LLM |
| Gerenciamento de ambiente | **uv** (Python), pnpm (TS), Nix, instalador em 1 comando (Linux, macOS, WSL2, Windows nativo, Termux) |
| Desktop | **Electron + React** + assistant-ui, xterm.js (terminal embutido), noVNC, CodeMirror, TanStack Query |
| Web | React + React Router (dashboard) |
| TUI | Ink (React no terminal), fork próprio |
| Protocolos | **ACP** (servidor: `acp_adapter/`; também cliente), **MCP**, API **compatível com OpenAI** (`api_server_openai_routes`), A2A |
| Gateway de mensagens | 25+ plugins: Telegram, Discord, Slack, **WhatsApp (Cloud API oficial e não oficial)**, Signal, Teams, Google Chat, e-mail, SMS, Matrix, Mattermost, LINE, iMessage (BlueBubbles), webhooks |
| Execução de comandos | 6 backends de terminal: local, Docker, SSH, Modal, Daytona, Vercel Sandbox (+ plugins) |
| Extensão | **Plugins e skills** (padrão aberto [agentskills.io](https://agentskills.io)); núcleo mínimo ("narrow waist") |

### Ideias para adotar
1. **Loop de aprendizado**: o agente cria skills depois de tarefas complexas, melhora skills durante o uso, recebe lembretes para
   persistir conhecimento e faz revisão em segundo plano (curador). No WWA+, as skills aprendidas passam por revisão humana antes de valer
   para a organização.
2. **Memória e modelagem do usuário**: memória curada pelo agente, busca FTS5 entre sessões com resumo, provedores de memória plugáveis (ex.: Honcho).
3. **Cache de prompt é sagrado**: nada muda no prompt de sistema ou nas ferramentas no meio de uma conversa (só a compactação),
   porque isso multiplica o custo. Alterações valem a partir da próxima sessão. Regra a adotar no runtime do WWA+ (impacto direto no custo de créditos).
4. **Núcleo estreito**: toda ferramenta do núcleo vai em toda chamada ao modelo, então capacidade nova entra como skill, ferramenta
   condicionada a serviço ou plugin. Teste de CI que trava mudanças no prompt/ferramentas sem aprovação.
5. **Sistema de aprovação de comandos** muito detalhado (detecção de comandos perigosos, níveis mínimos, modo "smart", espera por humano no gateway).
6. **Tool Gateway** (Nous Portal): uma assinatura cobre modelos **e** ferramentas (busca web, geração de imagem, TTS, navegador na nuvem).
   No WWA+ isso vira um **Tool Gateway cobrado em créditos**: o cliente não precisa juntar chaves de cinco serviços.
7. **Rotinas em linguagem natural** com entrega em qualquer canal ("todo dia às 8h, resumo das cobranças no WhatsApp").
8. **Sub-agentes isolados em paralelo**, com provedor, modelo e limites próprios; scripts Python que chamam ferramentas via RPC sem custo de contexto.
9. **Migração de outros agentes** (importador do OpenClaw): o WWA+ pode importar agentes do OpenClaw, do Hermes e de outros.
10. **Higiene de supply chain**: dependências fixadas, extras opcionais por provedor, *lockfile* regenerado só intencionalmente.

### Como o WWA+ usa o Hermes
- **Driver ACP de primeira classe** no WWA+ Desktop (já previsto em [08](08-workspace-desktop.md)).
- **Proposta: agente padrão empacotado.** Por ser MIT, o Hermes pode vir embutido no WWA+ Desktop como o agente "pronto para usar"
  de quem não tem assinatura do Claude ou do Codex, apontado para o **model gateway do WWA+** (endpoint compatível com OpenAI), com
  consumo cobrado em créditos. Assim o MVP do Desktop não depende de construir um loop de agente próprio. Ver ADR 021.

### Cuidados
- É um **agente pessoal** (um usuário, perfil em `~/.hermes`): não é multi-tenant. No WWA+ ele roda como processo isolado por agente,
  dentro do workspace e das políticas do host.
- **Python embutido** no desktop aumenta o instalador e a superfície de atualização (o Hermes resolve com `uv`); fixar versões e verificar integridade.
- Projeto grande e muito ativo: fixar versão, testar antes de atualizar e manter o NOTICE com a atribuição.
- O gateway dele também fala com WhatsApp não oficial: no WWA+ o padrão é a **Cloud API oficial**, e o não oficial é opcional, desligado por padrão e com aceite de riscos (ver [13](13-conexoes-canais.md)).

## Rakazo ([elie222/rakazo](https://github.com/elie222/rakazo)) · Apache-2.0

**O que é:** "colegas de equipe de IA que você possui": bots persistentes com memória, rotinas, apps
conectados e um computador próprio (browser, terminal, desktop). Self-hosted, qualquer modelo. Roda em
web, desktop (Electron), iPhone e Android, todos falando com o mesmo servidor. Se posiciona como alternativa
a OpenClaw, OpenAI Dots e similares.

**Por que importa:** é a referência mais próxima do WWA+ em **arquitetura multi-superfície**, e valida
quase toda a stack que tínhamos proposto.

### Stack

| Camada | Rakazo | WWA+ (proposta) |
|---|---|---|
| Monorepo | pnpm + Turborepo, Biome | igual |
| API | Hono + **oRPC** + Zod, MCP SDK | igual |
| Banco | PostgreSQL + Prisma | Postgres + Drizzle ou Prisma (decidir na spec 001) |
| Web | React 19 + Vite + React Router + TanStack Query + Tailwind | igual (TanStack Router ou React Router) |
| Auth | Better Auth (+ passkeys) | igual |
| Desktop | **Electron** hospedando a UI web, com electron-updater | revisado: Electron (ver ADR 004) |
| Mobile | **Expo** (expo-router, notifications, secure-store, updates) | igual |
| i18n | Lingui | adotar (constitution art. X) |
| Runtime de agente | `pi-agent-core` / `pi-ai` | avaliar como base do runtime |
| Execuções | Lease + fencing + heartbeat **no Postgres**, sem fila externa | revisado: começar assim (ver ADR 007) |
| Observabilidade | Sentry + OpenTelemetry | + Langfuse para traces de LLM |

### Padrões para adotar
1. **Adaptadores com fronteira rígida**: todo código de fornecedor fica em `packages/adapters/src/providers/<família>/<id>/`,
   e um provedor nunca importa outro. Contratos, banco, rotas e UI nunca citam fornecedor; capacidades são declaradas
   num *descriptor*. Checks automáticos de lint garantem a fronteira. Famílias que eles têm: models, messaging (WhatsApp,
   Telegram, Slack, Teams, Lark), integration (Composio, Pipedream), computer (Docker, E2B, Daytona, Kubernetes…),
   billing, secrets, storage, voice, email, memory.
2. **Testes de conformidade offline** por família de adaptador, além de emulador de modelo para testes determinísticos.
3. **Documentos vivos na raiz**: `VISION.md` (propósito e limites), `PRODUCT.md` (comportamento por capacidade),
   `DESIGN.md` (design system), `AGENTS.md`/`CLAUDE.md` (regras para agentes de código). Para o WWA+, isso complementa
   a constitution do Spec Kit.
4. **Aprovações nunca bloqueiam o chat**: o card de aprovação fica pendente e a conversa segue.
5. **Sub-agentes sem autoridade extra**: delegar não contorna aprovações.
6. **Execução durável sem infraestrutura extra**: o processo que torna uma execução "devida" a inicia; lease atômico
   garante execução única; workers varrem e recuperam execuções órfãs; deploy drena turnos em andamento. Self-host fica
   muito mais simples (só Postgres).
7. **Instalador de self-host em uma linha** (Docker Compose com segredos aleatórios gerados).
8. **Provedores de integração agregados** (Composio, Pipedream) para ter milhares de apps no dia 1.

### Onde o WWA+ diverge
- Rakazo é centrado em **bots pessoais/de equipe**; o WWA+ em **resultados de negócio por área** (packs, ROI, canais de clientes finais).
- Rakazo explicitamente **não quer** linguagem visual de fluxo ("rotinas são prompts agendados"). O WWA+ precisa de fluxos
  determinísticos para processos (cobrança, agendamento), então o Flow Builder continua no roadmap, mas **depois** das rotinas por prompt.
- Multi-tenant B2B com billing por workspace, parceiros/agências e white-label não são foco do Rakazo.

### Opção estratégica: fork vs. construção própria
| | Fork do Rakazo | Construção própria inspirada no Rakazo |
|---|---|---|
| Tempo até web+desktop+mobile | Semanas | Meses |
| Aderência ao produto WWA+ | Baixa no início (produto e filosofia diferentes) | Total |
| Custo de manutenção | Alto: divergência do upstream (~6.800 arquivos, release frequente) | Controlado |
| Licença | Apache-2.0 permite, exige NOTICE e atribuição | Pode copiar adaptadores pontuais com atribuição |

**Recomendação:** construção própria, com a **mesma stack e convenções** do Rakazo, reaproveitando código pontual
(adaptadores de canal, runner de execuções) sob Apache-2.0 com atribuição. Decisão pendente com o time.

## Open Dot ([composio-community/open-dot](https://github.com/composio-community/open-dot))

**O que é:** versão open source dos "Dots" da OpenAI: agentes pessoais que trabalham em segundo plano no próprio
computador. App desktop para Mac (Next.js + Electron com servidor local), usa chave OpenAI ou modelos abertos via OpenRouter.

**Por que importa:** é pequeno (~100 arquivos) e mostra soluções de UX e segurança que o WWA+ deve copiar.

### Ideias para adotar
1. **Regras de aprovação em linguagem natural**: o usuário escreve "quando for responder um e-mail, pergunte antes".
   Um **modelo pequeno revisa cada ação arriscada** contra essas regras e gera um card de aprovar/negar.
   Isso entra na governança do WWA+ (P7/P9) como "Políticas de ação".
2. **Cofre onde o modelo nunca vê a senha**: credenciais de sites ficam criptografadas (chave no Keychain) e são
   digitadas direto na página pelo runtime. Adotar o mesmo princípio para credenciais de clientes (constitution art. V).
3. **Leitura livre, escrita com permissão**: integrações leem sozinhas e pedem antes de enviar, postar, pagar ou alterar.
   Bom padrão de default para os packs.
4. **Browser persistente com takeover**: o agente usa um navegador logado; quando há login/captcha, o humano assume
   e devolve. Útil para sistemas legados sem API (comum em empresas brasileiras): entra como capacidade do runtime desktop/v1.
5. **Triggers de apps**: eventos externos (e-mail do banco, nova issue) acordam o agente com uma instrução.
6. **Voz que vira tarefa**: o que foi pedido na ligação continua rodando depois, e a transcrição aparece no chat.
7. **Skills aprendidas**: o agente salva skills para tarefas repetidas, sujeito a revisão no WWA+.
8. **Workspace de execução plugável**: nuvem (E2B), Docker local ou pasta local, escolhido automaticamente.

### Limitações (não copiar)
- Monousuário, sem login, "não coloque num servidor público": oposto do que um SaaS precisa.
- Acoplado a um fornecedor de modelo (Responses API) e a um agregador de integrações.

## OpenMausBot ([milind-soni/OpenMausBot](https://github.com/milind-soni/OpenMausBot)) · Apache-2.0 + `enterprise/` source-available

**O que é:** "seu próprio time de bots de IA num app de chat". Cada bot é um agente real (Claude ou Codex rodando
localmente) com personalidade, modelo, computador na nuvem e apps conectados. Electron para macOS, Windows e Ubuntu.

### Ideias para adotar
1. **Modelo open-core com entitlements**: tudo é Apache-2.0, exceto a pasta `enterprise/`, que é source-available e exige
   chave de licença em produção. Entitlements atuais: `whitelabel`, `sso`, `admin`, `budgets`, `billing`. Sem a pasta, o
   build vira a edição OSS e continua funcionando. Regra de roteamento: "qualquer usuário open source ia querer isso? vai pro
   core. Tem sabor de organização, admin ou plano? vai pro `enterprise/` atrás de um entitlement". **Marca, skills e conectores
   de um cliente são dados e configuração no repositório dele, nunca um fork.** Excelente modelo para o self-host e o white-label do WWA+.
2. **Drivers de agente + stream canônico de eventos**: cada provedor (CLI do Claude, Codex, Grok) tem um driver que normaliza o
   protocolo nativo num único stream de eventos (logado em NDJSON por thread). Driver desconhecido degrada para "indisponível",
   nunca derruba a frota.
3. **Permission broker** central para os pedidos de permissão de todos os agentes.
4. **Servidor MCP com plano de controle limitado**: expõe inspecionar bots, ler transcrições, criar tarefas e enviar trabalho,
   mas **não** expõe aprovações, exclusão, credenciais ou ciclo de vida de computadores. Adotar essa mesma fronteira no servidor MCP do WWA+.
5. **CLI headless para scripts e CI**: `team apply team.yaml`, `run "Bot" "tarefa" --export ./out`, saída `--json` e exit codes.
   Confirma o desenho do `wwa` (agents as code).
6. **Previews HTML de cada tela** versionados no repo para revisar UX antes de implementar.

### Base de código reutilizável (revisto em 30/11/2026)
O OpenMausBot se apresenta como **a alternativa open source ao Grok Bot** (e a Meta Muse, OpenAI dots e Cue by Manus): bots num app de chat,
cada um com personalidade, modelo, **computador na nuvem** e apps conectados, rodando Claude ou Codex por baixo. É o mesmo espaço de produto
do OpenBot, com uma diferença decisiva: **o núcleo é Apache-2.0**, então o WWA+ pode reaproveitar código, e não só ideias.
- **Pode**: usar, modificar e distribuir o código fora de `enterprise/`, mantendo `LICENSE` e `NOTICE` e registrando a origem em `THIRD_PARTY.md`.
- **Não pode**: usar `enterprise/` em produção (licença própria com chave; white-label e hospedagem para terceiros exigem contrato) nem as
  marcas OpenMausBot e MausBot nem o mascote (a Apache não concede marca).
- **Tamanho e stack** (dez/2026): cerca de 10 mil arquivos, TypeScript estrito, React 19, Electron (macOS, Windows, Ubuntu), servidor Node,
  relay, companion, conector, telas de prévia em HTML (onboarding, inbox, cartões de pergunta, relay do celular, medidor de uso, armazenamento,
  "emprestar" e "mover" computador, apps locais, mascote).
- **Como entra no WWA+**: é a **segunda base técnica candidata** para a frente desktop, ao lado dos pacotes do t3code (ADR 026). A spec do
  shell desktop (030) começa com um spike que decide, módulo a módulo, entre reaproveitar do OpenMausBot (núcleo Apache), dos pacotes do
  t3code (MIT) ou construir (ADR 095). Os módulos de "bots num app de chat" que o OpenBot também tem (computador por bot, cartões de pergunta,
  relay do celular, uso, armazenamento, mover entre máquinas) são os primeiros a avaliar, porque o OpenBot só pode servir de ideia.

## Codync ([leepokai/Codync](https://github.com/leepokai/Codync)) · Apache-2.0

**O que é:** transforma os agentes de código do computador (Claude Code, Codex, Cursor, Gemini, Copilot, OpenCode e ~40 outros)
em bots persistentes que você aciona do iPhone, desktop ou terminal. Host em Rust, iPhone em SwiftUI, desktop em Electron, relay em Cloudflare.

### Ideias para adotar
1. **Agnóstico de agente via [Agent Client Protocol (ACP)](https://agentclientprotocol.com)**: qualquer agente do registro ACP vira um
   bot, detectado automaticamente ou baixado no primeiro uso. Para o WWA+, isso significa suportar **runtimes de agente externos** além
   do runtime próprio: a empresa pode plugar um agente que já usa.
2. **Relay com criptografia ponta a ponta**: o celular alcança o computador de qualquer lugar sem VPN nem porta aberta; o relay só
   repassa texto cifrado. Mesma rede? Conexão direta. Modelo para o **runtime local do desktop** ser acessível pelo mobile e pela cloud.
3. **Pareamento de dispositivo com código de 6 dígitos**: a conta sozinha nunca libera um computador; cada computador aprova cada dispositivo.
4. **Sincronização por revisão global** (`since: rev`): reconexão sem perder eventos. Bom padrão para mobile e desktop offline.
5. **Push privado**: o texto da notificação é selado com a chave do celular, então o relay de push não lê o conteúdo.
6. **Bots pedem ajuda a outros bots** via um servidor MCP `team`: cada um mantém seu agente, pasta e aprovações.
7. **Chat mostra só o que importa** (mensagens, resposta final, cards de aprovação); tool calls, diffs e raciocínio ficam a um toque em "conversa completa".
8. **Leitura de limites de uso** das assinaturas dos agentes, exibida em widgets e na barra de menu.

## OpenClaw e OpenManus (resumo)

- **OpenClaw** ([openclaw/openclaw](https://github.com/openclaw/openclaw)): TypeScript em Node 24 (núcleo, gateway, CLI), UI web em SolidJS,
  apps nativos em Swift (macOS/iOS) e Kotlin (Android), Rust para o túnel P2P (iroh). SQLite local e Postgres (Kysely) no servidor,
  cron em processo, sem Redis/RabbitMQ. Cada provedor e canal é uma extensão.
- **OpenManus** ([FoundationAgents/OpenManus](https://github.com/FoundationAgents/OpenManus)): Python 3.12 + Pydantic + asyncio, SDK `openai`,
  Playwright/browsergym, sandbox Docker ou Daytona, MCP. Sem fila nem banco. Referência de loop de agente, não de produto.

## Síntese: o que as referências confirmam

| Tema | Consenso | Decisão no WWA+ |
|---|---|---|
| Linguagem do produto | TypeScript em OpenBot, OpenClaw, Rakazo, OpenMausBot e Open Dot; Rust só no host do Codync; Python no núcleo do Hermes e no OpenManus (com shells TS no Hermes) | TypeScript é o padrão do ecossistema (ver ADR 001) |
| Desktop | Electron em OpenBot, Rakazo, OpenMausBot, Open Dot e Codync | Electron (ADR 004) |
| Filas | Banco local/Postgres em todos; ninguém usa Redis ou RabbitMQ | Postgres na cloud, SQLite no host local (ADR 017) |
| Topologia | OpenBot separa plano de controle (nuvem) e plano de dados (host) | Adotar como modo de implantação (ADR 018) |
| Mobile | Expo (Rakazo) ou nativo (Codync) | Expo, reavaliando módulos nativos para widgets/Live Activity |
| Protocolos | MCP para ferramentas; ACP para agentes | MCP (ADR 009) + ACP para runtimes externos (ADR 013) |
| Integrações | Composio/Pipedream como agregadores | Adaptadores agregadores + conectores BR nativos (ADR 012) |
| Aprovações | Card não bloqueante, broker central, regras em linguagem natural | Políticas de ação + broker (F2/P7) |
| Modelo de negócio | Open-core com entitlements e chave de licença (OpenMausBot) | Entitlements por plano na cloud e chave de licença no self-host (ADR 014) |
| Mobile ↔ local | Relay E2E + pareamento de dispositivo | Relay para o runtime local (v1) |
| Lacuna de todos | Nenhum (nem o OpenBot) é multi-tenant B2B com Enterprise/organizações, billing por créditos, backoffice e packs de negócio | É exatamente o espaço do WWA+ |
