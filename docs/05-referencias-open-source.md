# 05 · Referências open source

Repositórios estudados para não reinventar o que já foi resolvido: Rakazo, Open Dot, OpenMausBot e Codync. Análise feita em nov/2026 sobre o branch principal de cada um.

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

## Síntese: o que as quatro referências confirmam

| Tema | Consenso | Decisão no WWA+ |
|---|---|---|
| Desktop | Electron nas quatro | Electron (ADR 004) |
| Mobile | Expo (Rakazo) ou nativo (Codync) | Expo, reavaliando módulos nativos para widgets/Live Activity |
| Protocolos | MCP para ferramentas; ACP para agentes | MCP (ADR 009) + ACP para runtimes externos (ADR 013) |
| Integrações | Composio/Pipedream como agregadores | Adaptadores agregadores + conectores BR nativos (ADR 012) |
| Aprovações | Card não bloqueante, broker central, regras em linguagem natural | Políticas de ação + broker (F2/P7) |
| Modelo de negócio | Open-core com entitlements e chave de licença (OpenMausBot) | Entitlements por plano na cloud e chave de licença no self-host (ADR 014) |
| Mobile ↔ local | Relay E2E + pareamento de dispositivo | Relay para o runtime local (v1) |
| Lacuna de todos | Nenhum é multi-tenant B2B com Enterprise/organizações, billing por créditos, backoffice e packs de negócio | É exatamente o espaço do WWA+ |
