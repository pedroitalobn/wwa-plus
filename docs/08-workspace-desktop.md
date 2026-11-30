# 08 · WWA+ Desktop: workspace local-first de colegas de IA

## Objetivo

O WWA+ Desktop é um **workspace local-first para colegas de IA persistentes**, com paridade funcional com o OpenBot
(referência principal, ver [05](05-referencias-open-source.md)) e uma camada empresarial que o OpenBot não tem.

Em um só app desktop:
- agentes que usam **o Codex App Server local e o Claude Code**, mais **Grok CLI, OpenCode, Gemini, Cursor CLI, Cline CLI,
  Kimi Code CLI, Devin CLI, GitHub Copilot CLI, Mistral Vibe e Hermes Agent via ACP**, além do runtime próprio do WWA+ para qualquer modelo;
- **cada agente com seu workspace e sua conversa**;
- **filas locais**, **transferência de arquivos**, **navegador embutido** e **mensagens entre agentes**.

> O OpenBot tem licença não comercial: o WWA+ implementa tudo **do zero**, usando o OpenBot só como referência de produto.

## Paridade de funcionalidades

| Capacidade do OpenBot | No WWA+ Desktop | A mais no WWA+ |
|---|---|---|
| Agentes persistentes sobre Codex, Claude Code e agentes ACP | Drivers de agente (ver abaixo) | Runtime próprio para qualquer LLM via model gateway |
| Criação e edição de agente por prompt (instruções, avatar, seções) | Igual, no desktop e no mobile | Packs e templates da organização |
| Workspace e conversa por agente | Pasta isolada + conversa única persistente por agente | Políticas de pasta definidas pela organização |
| Filas FIFO com pausar, retomar, cancelar, à prova de crash | Filas locais em SQLite por agente e por canal | Limites por plano e por provedor |
| Mensagens entre agentes, respostas, reações, imagens, arquivos | Servidor MCP `team` embutido em todo agente | Políticas de quem fala com quem, auditoria |
| Chats compartilhados com dono da tarefa, delegação, Stop/Resume/Reassign/Archive | Igual | Visibilidade por time/departamento |
| Navegador embutido persistente controlado pelos agentes | Navegador por agente com perfil persistente e takeover | Allowlist de domínios, cofre em que o modelo não vê senhas |
| Computer use (macOS, Windows, Linux) | Opcional, por permissão | Desligado por padrão em organizações |
| Endpoints compatíveis com OpenAI, agentes ACP customizados, Ollama/LM Studio | Igual | Catálogo de modelos e BYOK da organização |
| Monitoramento de contexto e compactação automática | Igual | — |
| Modelo, raciocínio e notificações por agente | Igual | Personalização de identidade (F8) |
| Servidor headless (Linux, Docker) e acesso por web/mobile | Host headless + relay | Hosts gerenciados no backoffice |
| Rotinas e webhooks | Rotinas, encadeamento entre agentes, webhooks | Créditos, políticas e aprovações |
| Contas opcionais | Login WWA+ (Enterprise → Organização → Workspace) | RBAC, SSO, billing, auditoria central |

## Arquitetura do host

```
┌───────────────────────────── WWA+ Desktop (Electron) ─────────────────────────────┐
│  Renderer (React)  ◄── preload (ponte tipada, sem regra de negócio) ──►  Main      │
│                                                                          │         │
│  ┌──────────────────────────── Host (processo principal, TypeScript) ────▼──────┐  │
│  │ AgentService · ConversationRuntime · Filas (DrainScheduler) · Mailbox/arquivos │  │
│  │ Rotinas · Servidor MCP `team` · Broker de permissões · Navegador (CDP)         │  │
│  │                                                                                │  │
│  │ Drivers de agente ──► stream canônico de eventos ──► projeções no SQLite ──► UI│  │
│  │   ├─ Claude Code (Claude Agent SDK)                                            │  │
│  │   ├─ Codex App Server (JSON-RPC via stdio)                                     │  │
│  │   ├─ ACP (Grok, OpenCode, Gemini, Cursor, Cline, Kimi, Devin, Copilot,         │  │
│  │   │        Mistral Vibe, Hermes, agentes ACP customizados)                     │  │
│  │   └─ Runtime WWA+ (loop próprio + model gateway: APIs, OpenAI-compatible,      │  │
│  │        Ollama, LM Studio)                                                      │  │
│  │                                                                                │  │
│  │ SQLite local (wwa.db): agentes, conversas, filas, anexos, sessões, rotinas     │  │
│  └───────────────┬───────────────────────────────────────────┬───────────────────┘  │
│                  │ processos filhos                          │ túnel só de saída     │
│        CLIs dos agentes (versões oficiais,             Plano de controle WWA+       │
│        hash verificado, sem modificação)               (login, políticas, catálogo, │
│                                                         auditoria, relay p/ mobile) │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

Regras (inspiradas nas fronteiras do OpenBot, implementadas do zero):
- `contracts` não depende de Electron, Node, UI nem nuvem; o renderer nunca importa o host; o preload só mapeia chamadas tipadas;
  o main valida toda entrada não confiável.
- **Driver nunca escreve estado de UI**: emite eventos canônicos; o `AgentService` grava projeções no SQLite e só então a UI é notificada.
- O SQLite é a fonte da verdade local; pastas de login dos provedores (`~/.claude`, `~/.codex`…) pertencem aos provedores e nunca são lidas pelo WWA+.

## Drivers de agente

Um contrato único, implementado por cada driver:

| Operação | Descrição |
|---|---|
| `detect` / `install` / `update` | Encontra o CLI instalado ou baixa a versão oficial, verifica o hash de integridade, não modifica o binário; checa atualizações periodicamente |
| `authStatus` / `connect` | Mostra se o provedor está pronto; o login sempre acontece **no fluxo oficial do provedor** (o WWA+ nunca lê nem guarda credenciais) |
| `startSession` / `resumeSession` | Abre ou retoma a sessão do agente na pasta do workspace |
| `sendTurn` / `steer` / `cancel` | Envia a mensagem, ajusta o turno em andamento, interrompe |
| `events` | Stream normalizado: texto, raciocínio, tool calls, diffs, pedidos de permissão, uso de tokens, fim do turno |
| `permissions` | Encaminha pedidos de permissão do agente ao broker do WWA+ |
| `compact` / `history` | Compactação de contexto e importação de histórico |
| `models` / `usage` | Modelos disponíveis e limites de uso da conta |

| Driver | Protocolo | Agentes |
|---|---|---|
| **Claude** | Claude Agent SDK (TypeScript), que inicia o Claude Code CLI | Claude Code |
| **Codex** | Codex App Server (JSON-RPC sobre stdio) | Codex |
| **ACP** | [Agent Client Protocol](https://agentclientprotocol.com) com o SDK TypeScript oficial; registro ACP para descoberta | Grok CLI, OpenCode, Gemini, Cursor CLI, Cline CLI, Kimi Code CLI, Devin CLI, GitHub Copilot CLI, Mistral Vibe, Hermes Agent e agentes ACP customizados |
| **WWA+ (padrão)** | **Hermes Agent (MIT) empacotado**, via ACP, apontado para o model gateway do WWA+ (proposta, ADR 021) | Qualquer modelo: APIs diretas, gateways, endpoints compatíveis com OpenAI, Ollama, LM Studio, cobrado em créditos |

Um driver desconhecido ou quebrado aparece como "indisponível" e nunca derruba os outros agentes.

**Vocabulário canônico versionado (inspirado no Agent of Empires):** o núcleo do host só entende ACP padrão e um pequeno vocabulário
próprio do WWA+, com versão própria. O que é específico de cada agente é traduzido **fora do núcleo**, por um adaptador por sessão.
Primitivas têm lease que expira, chave de idempotência e ordenação; a integração **falha fechada** (perda de integração no meio da sessão
vira evento explícito; adaptador inválido na partida recusa a sessão); e um **verificador de conformidade** roda no CI de cada driver.

**Detecção de status em três níveis:** básica (processo vivo), leitura da saída do terminal, ou hooks do próprio agente (o mais confiável).

**Plugins:** o host tem núcleo pequeno; capacidades opcionais são plugins com manifesto versionado e **permissões declaradas**, cujo worker
fala JSON-RPC por stdio em qualquer linguagem e pode contribuir configurações e páginas na interface. Ligar ou desligar plugins exige
**elevação** (confirmação forte) e segue a política da organização.

## Por agente

- **Workspace**: pasta própria (`~/WWA/<organização>/<agente>/`), com arquivos, skills (`SKILL.md`) e configuração de MCP.
- **Conversa**: uma conversa contínua; sessões do provedor por baixo são detalhe de implementação (retomadas ou recriadas).
- **Identidade**: nome, avatar, função, instruções e estilo (F8); criação e edição por prompt, com revisão antes de salvar.
- **Configuração**: driver, modelo, nível de raciocínio, fallback, notificações, estado do navegador e dos painéis.
- **Memória**: fatos persistentes revisáveis; compactação automática antes de estourar a janela de contexto.
- **Nível de permissão**: **Só workspace** · **Perguntar antes** (padrão em organizações) · **Acesso total** (só se a política da organização permitir).

## Filas locais

- **FIFO por agente** e **por canal compartilhado**, persistidas no SQLite: sobrevivem a crash e reinício.
- Pausar, retomar, cancelar, reordenar e editar itens; cada item tem dono, origem (usuário, agente, rotina, webhook) e status.
- `DrainScheduler` garante um turno por vez por agente e limites de concorrência por conta de provedor.
- Rotinas, webhooks e mensagens de outros agentes entram na mesma fila, sem caminho paralelo.

## Transferência de arquivos

- Anexos entre usuário ↔ agente, agente ↔ agente e dispositivo ↔ host (mobile/web enviando para o desktop).
- Caminhos gerenciados, limite de tamanho, hash, manifesto e verificação de tipo; um arquivo gerado pelo agente só aparece
  depois que a mensagem e o anexo são gravados juntos (transação).
- Exclusões vão para um outbox que repete até concluir; políticas de DLP da organização podem bloquear tipos ou destinos.

## Navegador embutido

- Navegador Chromium do próprio Electron, com **perfil persistente por agente** (logins ficam salvos).
- Ferramentas via CDP: abrir, ler (snapshot acessível), clicar, digitar, preencher formulários, baixar, capturar tela.
- **Takeover**: em login, captcha ou 2FA, o humano assume o navegador e devolve ao agente.
- **Cofre de credenciais**: senhas digitadas direto na página pelo host; o modelo nunca vê o valor.
- Políticas da organização: allowlist/denylist de domínios, bloqueio de downloads, gravação para auditoria.
- **Computer use** (controle da tela inteira) é opcional, por permissão, desligado por padrão em organizações.

> O navegador embutido é um dos motivos para Electron (Chromium + CDP); o Tauri usa o WebView do sistema e não oferece o
> mesmo controle no macOS.

## Extensão de navegador (v0.2)
Painel lateral do WWA+ no Chrome e no Edge, que funciona como cliente (chat, aprovações, fila de atenção). A pessoa pode **compartilhar uma
aba** com um agente para ele agir com o login dela, com interruptor visível, escopo da aba, aprovação pelos portões e registro na auditoria.

## CLIs dos provedores e atualizações
- Os CLIs de provedores (Claude Code, Codex e outros) são baixados, verificados, fixados por versão e atualizados à parte do app, com uma
  **lista de bloqueio remota** de versões que quebraram.
- O próprio desktop atualiza em **liberação gradual** (uma fração dos usuários primeiro, depois todos), com janela de recuperação.

## Mensagens entre agentes

- Todo agente recebe um **servidor MCP `team`** embutido: listar agentes visíveis, enviar mensagem, responder, reagir,
  delegar tarefa, transferir arquivo e consultar o status de uma tarefa delegada.
- A mensagem entra na fila do destinatário; a resposta volta como novo turno para quem pediu.
- **Chats compartilhados** (canais) com vários agentes e pessoas: um **dono da tarefa** por vez, delegação explícita, histórico
  compartilhado e controles **Stop, Resume, Reassign, Archive e Restore**.
- Proteções: política de quem pode falar com quem, limite de saltos e rodadas (evita loops), aprovações nunca contornadas por delegação.

## Camada empresarial (o que o OpenBot não tem)

| Controle | Como |
|---|---|
| Login e tenancy | O desktop entra numa organização WWA+; agentes pertencem a um workspace, time ou usuário |
| Políticas centrais | O plano de controle envia: drivers e modelos permitidos, nível máximo de permissão, pastas permitidas, domínios do navegador, DLP, retenção |
| Inventário | O backoffice e o admin da organização veem hosts, versões, agentes e status; **kill switch remoto** |
| Auditoria | Metadados de turnos, ações e permissões enviados ao plano de controle (conteúdo só se a política mandar) |
| Créditos | Uso pelo model gateway do WWA+ entra no ledger (F4); uso com a conta do próprio provedor é só medido |
| Catálogo | Agentes publicados como templates da organização ou da Enterprise; packs instaláveis no desktop |
| Acesso remoto | Web e mobile alcançam os agentes do desktop ou do host headless pelo relay criptografado (sem abrir portas) |
| Hosts | Desktop pessoal, **host headless** (Linux/Docker, 1 comando) ou **host gerenciado** pela WWA; o mesmo host serve de plano de dados (ADR 018) e de Connector (doc 07) |

> A escolha de harness, local e credencial vale também fora do desktop (WWA+ Cloud e celular): ver [12](12-harness-local-credencial.md).

## Termos dos provedores (obrigatório ler)

O WWA+ é um produto comercial; os termos de cada provedor valem para o uso dos CLIs:

- **Claude (Anthropic)**: a página legal do Claude Code diz que produtos construídos com o Agent SDK devem usar **chave de API**
  (Claude Console) ou um provedor de nuvem suportado (Bedrock, Vertex, Foundry), e que terceiros **não podem** oferecer login do
  Claude.ai no próprio app, rotear requisições pelos planos Free/Pro/Max em nome dos usuários, nem coletar ou intermediar
  credenciais. Um usuário final pode entrar no binário **não modificado** do Claude Code com a própria assinatura, pelo fluxo da Anthropic.
- **Consequências no WWA+**:
  - em organizações, o padrão para Claude é **chave de API da organização** (direto, Bedrock, Vertex ou Foundry), via BYOK ou via model gateway do WWA+;
  - o login com assinatura pessoal só é permitido como **uso individual**, iniciado pelo próprio usuário no fluxo oficial, e **nunca**
    compartilhado com outros membros do time (o OpenBot classifica esse compartilhamento como alto risco);
  - o WWA+ nunca lê, guarda ou transporta credenciais de provedor;
  - para uso de assinaturas em escala, consultar a área comercial da Anthropic.
- **OpenAI (Codex) e demais provedores**: verificar os termos de cada um sobre uso por ferramentas de terceiros antes de liberar
  login por assinatura; preferir chaves de API ou contas enterprise.
- O admin da organização pode **desligar o login por assinatura** e exigir apenas chaves da organização.

*Não é parecer jurídico: validar com o jurídico antes do lançamento.*

## Ilha do desktop

Uma pílula de vidro no alto da tela (no MacBook, no notch) mostra o que os agentes fazem e o que precisa da pessoa, com aprovar, responder e
assumir o navegador sem abrir o app. Alimentada pela fila de atenção, a mesma do push e do Live Activity: ver o doc [35](35-ilha-e-fila-de-atencao.md).

## Superfícies

| Superfície | Papel |
|---|---|
| **Desktop** (macOS, Windows, Linux) | App completo + host local |
| **Host headless** (Linux, Docker) | Agentes sempre ligados para a organização, sem tela |
| **Web e mobile** | Conversar com os agentes, aprovar, enviar arquivos, ver status (via relay) |
| **CLI** `wwa` | Gerenciar host, agentes, filas e rotinas por script |

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Shell Electron, host com SQLite, drivers **Claude**, **Codex** e **ACP** (com detecção e download verificado), **Hermes empacotado como agente padrão** apontado para o model gateway, workspace e conversa por agente, criação por prompt, filas locais, anexos, navegador embutido com takeover, servidor MCP `team`, níveis de permissão, login na organização + políticas básicas |
| **v0.2** | Chats compartilhados com dono da tarefa, rotinas e webhooks no host, host headless (Linux/Docker), acesso pelo mobile e web via relay, inventário e kill switch, cofre de credenciais do navegador |
| **v1** | Computer use, host gerenciado pela WWA, DLP e gravação de navegador, catálogo de templates da Enterprise, auditoria de conteúdo opcional |
