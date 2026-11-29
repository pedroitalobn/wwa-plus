# 09 · Orquestração, harness e controle remoto (mobile)

## Termos

| Termo | O que é | No WWA+ |
|---|---|---|
| **Harness** | O programa que *executa um agente*: loop de turnos, chamadas ao modelo, ferramentas, permissões, contexto | Claude Code, Codex, agentes ACP, **Hermes** (padrão) e o harness próprio da cloud |
| **Orquestrador** | O que *coordena vários agentes e conversas*: filas, delegação, eventos, aprovações, efeitos colaterais, recuperação | O host do WWA+ (desktop, headless ou gerenciado) e o runtime da cloud |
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

## Modelo multiagente: Run → Task → Dispatch

Para tarefas que envolvem vários agentes, o orquestrador adota o **modelo do Orca** (MIT), sobre a base de event sourcing do t3code:

| Conceito | No WWA+ |
|---|---|
| **Run** | Objetivo com caixa de entrada do coordenador (ex.: "Fechar o mês de novembro") |
| **Task** | Item com especificação, **dependências (DAG)**, escopo de permissões e orçamento de créditos; estados pendente → pronta → despachada → concluída / falhou / bloqueada |
| **Dispatch** | Uma tentativa da Task num agente específico (WWA+ Harness, Claude Code, Codex, ACP), num local (desktop, servidor, WWA+ Cloud) e com modelo/esforço próprios; é a autoridade sobre a conclusão |
| **Mailbox** | Mensagens tipadas entre coordenador e trabalhadores (status, pergunta, escalonamento, conclusão, heartbeat), FIFO com confirmação, persistidas como eventos |
| **Decision gate** | Pergunta que bloqueia uma Task até alguém decidir; pode ser respondida por um **humano no celular** |
| **Crew** | Painel ao vivo da equipe de agentes: quem faz o quê, progresso, última mensagem, aprovações pendentes (web, desktop e celular) |

Regras adotadas:
- **Coordenador não fica bloqueado esperando**: despacha, encerra o turno e é acordado por eventos (consumo de créditos só quando há algo a fazer).
- **Conclusão honesta**: "concluída" significa que o trabalho foi feito mesmo com achados ruins (listados); "falhou" é só quando não conseguiu executar.
- **Aprovações não sobem de autoridade**: pedido de permissão de um trabalhador vai para um humano; o coordenador pode negar com motivo,
  e só aprova se a política da organização permitir (e dentro da autonomia conquistada, doc 10).
- **Retentativas explícitas e idempotentes**, com ID de requisição reaproveitado.
- **Paralelismo isolado**: cada trabalhador no seu workspace; a mesma Task pode rodar em dois agentes para comparar e escolher.
- Exemplos de negócio: "fechar o mês" (cobrança, conciliação, relatório), "lançar campanha" (segmentação, criativos, revisão jurídica,
  agendamento), "onboarding de cliente" (cadastro, contrato, kickoff).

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
nem exclusão (fronteira também adotada no OpenMausBot).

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
