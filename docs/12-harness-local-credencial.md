# 12 · Qualquer harness, em qualquer lugar, com a credencial do usuário

> **Regra:** independentemente de onde o usuário está (desktop, web ou celular), ele escolhe **qual harness** roda o agente
> (o WWA+ Harness ou um de terceiros), **onde** ele roda (no próprio computador ou na nuvem) e **com qual credencial**
> (créditos WWA+, chave de API própria ou login na própria assinatura). As três escolhas são independentes.

## As três escolhas

```
         HARNESS                         LOCAL                              CREDENCIAL
 ┌──────────────────────┐   ┌──────────────────────────────────┐   ┌──────────────────────────────────┐
 │ WWA+ Harness         │   │ Meu desktop                      │   │ Créditos WWA+ (gateway)          │
 │ Claude Code          │ × │ Meu servidor (host headless)     │ × │ Chave de API própria (BYOK)      │
 │ Codex                │   │ WWA+ Cloud (ambiente gerenciado) │   │ Login na minha assinatura        │
 │ Agentes ACP (Gemini, │   │                                  │   │ (Claude, ChatGPT, Gemini,        │
 │ Cursor, Grok, Hermes,│   │                                  │   │  Copilot, Cursor…)               │
 │ OpenCode, Kimi…)     │   │                                  │   │                                  │
 └──────────────────────┘   └──────────────────────────────────┘   └──────────────────────────────────┘
                     controlado de qualquer cliente: desktop · web · celular · CLI
```

| Escolha | Opções | Observação |
|---|---|---|
| **Harness** | WWA+ Harness · Claude Code · Codex · qualquer agente ACP | O WWA+ Harness é o padrão; os demais pelo contrato de driver ([08](08-workspace-desktop.md), [09](09-orquestracao-e-controle-remoto.md)) |
| **Local** | Desktop · host headless próprio · **WWA+ Cloud** | Na nuvem, cada usuário/agente roda num **ambiente gerenciado isolado** (abaixo) |
| **Credencial** | Créditos WWA+ · BYOK · login de assinatura | Disponibilidade por provedor e local segue a **matriz de termos** (abaixo) |

O celular é cliente: dele o usuário cria agentes, escolhe as três opções, conecta credenciais e ativa a nuvem, mas a execução acontece
no desktop, no servidor ou na WWA+ Cloud.

## WWA+ Cloud: ambientes gerenciados

Para rodar **qualquer harness** na nuvem (inclusive Claude Code e Codex, que são CLIs com acesso a arquivos e terminal), a WWA+ Cloud
oferece **ambientes gerenciados**: o mesmo software do host desktop, rodando num sandbox isolado.

| Aspecto | Como |
|---|---|
| Isolamento | Um ambiente por usuário (ou por agente, se a política exigir) em **microVM/container isolado**; sem acesso a outros tenants nem à rede interna da WWA |
| Software | O mesmo host do desktop (orquestrador + drivers + WWA+ Harness), então o comportamento é idêntico em qualquer local |
| Persistência | Volume próprio e criptografado com chave do usuário: workspace dos agentes, memória e o estado de login dos CLIs |
| Custo baixo | **Hiberna quando ocioso** e acorda ao receber mensagem, rotina ou webhook |
| Rede | Política de saída por organização (allowlist), proxy da WWA, sem portas de entrada (acesso via relay) |
| Provedores de sandbox | Atrás de adaptadores (ADR 011): Kubernetes com isolamento forte, Firecracker, E2B, Daytona, Fly e outros |
| Região | Brasil por padrão; segue a política de residência da organização |
| Cobrança | Tempo de computação e armazenamento em créditos; o uso de modelo só é cobrado quando a credencial é a dos créditos WWA+ |

**Ambientes de projeto** (contrato do UHP): arquivos e dependências de um projeto (scripts, templates, modelos de documento, pacotes)
**construídos uma vez** e montados **somente leitura** em toda sessão que os nomeia, em vez de cada sessão subir e reinstalar tudo; a área
de trabalho da sessão continua própria e com checkpoint por turno. No runner, **cada sessão roda como um usuário próprio do sistema
operacional**, nunca como root. Ao mover um agente para outro local (desktop → cloud, ou para um servidor UHP do cliente) vai só a
configuração: chaves, sessões e arquivos gerados não são copiados.

**Computadores Windows e macOS para agentes** (v1, experimental no início): além de Linux, ambientes com Windows (e macOS onde a licença
permitir) para agentes que precisam operar programas de desktop, com uso de computador, tela remota (doc 37) e as mesmas regras de rede e
auditoria.

**N agentes × M ambientes (doc 20):** snapshot e clone de ambientes, um agente usando vários sandboxes para comparar configurações, enxames
de agentes em várias VMs, tudo configurável pelo próprio agente dentro de orçamento e política.

**Ativar a nuvem** ("Continuar na nuvem"): um agente que roda no desktop pode ser movido ou espelhado na WWA+ Cloud em um toque, inclusive
pelo celular. O workspace e o histórico são sincronizados; a sessão do provedor recomeça com **handoff de contexto** quando ele não
consegue retomar a sessão original. O caminho inverso (trazer de volta ao desktop) também existe.

> O agente de negócio de alto volume (WhatsApp, webchat) continua no **runtime multi-tenant da cloud** com o WWA+ Harness, que escala
> melhor; harnesses de terceiros na nuvem rodam em ambientes gerenciados.

## Credenciais

> **Decisão de 29/11/2026:** o padrão passa a ser a **conta do próprio cliente** (BYOK ou assinatura); créditos WWA+ para modelos viram opção.

### 1. Créditos WWA+ (opcional)
O agente usa o model gateway e o Tool Gateway da WWA+; o consumo sai dos créditos do plano. Nenhuma chave necessária.

> **Reforço (doc 19):** chaves de API **nunca chegam ao ambiente** do agente: ele recebe um marcador e a chave real é inserida na saída pelo
> proxy de rede do WWA+. **Pool de contas com failover**: ao bater o limite de uma chave/conta, o turno continua em outra (assinaturas pessoais só
> da mesma pessoa e se a matriz de termos permitir). **Passar a posse** de uma sessão troca para as credenciais do novo dono.

### 2. Chave de API própria (BYOK)
- Suporta chaves de Anthropic, OpenAI, Google, Bedrock, Vertex, Azure/Foundry, OpenRouter, xAI, Mistral, DeepSeek e qualquer endpoint compatível.
- Colada uma vez (desktop, web ou celular), guardada no **cofre** com envelope encryption; **nunca é mostrada de novo** nem enviada ao modelo.
- Injetada **somente** no ambiente que roda aquele agente (variável de ambiente do CLI ou configuração do gateway).
- Escopo: **pessoal** ou **da organização** (o admin pode exigir só chaves da organização).
- Uso medido para relatórios; a WWA+ cobra apenas a taxa de plataforma e a computação na nuvem.

### 3. Login na assinatura do usuário
- O login acontece **sempre no fluxo oficial do provedor** (página do provedor no navegador, ou código de dispositivo: o CLI mostra um
  link e um código, o usuário confirma na página do provedor, inclusive pelo celular).
- O token fica **onde o CLI do provedor o guarda**, dentro do ambiente do usuário: no computador dele ou no volume criptografado e exclusivo
  dele na WWA+ Cloud. **Os serviços da WWA+ nunca leem, copiam, transportam nem guardam essas credenciais.**
- Agentes que usam assinatura pessoal são **pessoais**: outros membros do time não conseguem acionar esses agentes com a conta da pessoa.
- Mover um ambiente não leva o login junto: é preciso entrar de novo no destino.
- Limites de uso da assinatura são lidos do CLI e mostrados ao usuário (desktop, web e celular).

### Matriz de termos (controlada pela WWA, revisada pelo jurídico)

Cada combinação **provedor × modo de credencial × local × compartilhamento** tem um status definido em configuração, não em código.
Situação inicial proposta, a partir do que os provedores publicam:

| Provedor | Créditos WWA+ | BYOK | Assinatura no desktop (uso individual) | Assinatura na WWA+ Cloud (uso individual) | Assinatura compartilhada com o time |
|---|---|---|---|---|---|
| **Anthropic (Claude Code)** | ✅ | ✅ (forma recomendada pela Anthropic para produtos com Agent SDK) | ⚠️ permitido pelo texto da Anthropic quando o usuário entra no binário não modificado pelo fluxo dela | ⚠️ o texto da Anthropic cita "plataforma que hospeda o Claude Code", mas exige que a WWA não intermedeie credenciais: **validar com o jurídico** | ❌ |
| **OpenAI (Codex)** | ✅ | ✅ | ⚠️ verificar termos | ⚠️ verificar termos | ❌ |
| **Google, GitHub Copilot, Cursor, xAI, demais** | ✅ | ✅ | ⚠️ verificar termos de cada um | ⚠️ verificar termos de cada um | ❌ |

- ⚠️ = liberado só depois da revisão jurídica daquele provedor; até lá a opção aparece desativada com explicação.
- A Anthropic diz que terceiros não podem oferecer login do Claude.ai dentro do próprio app nem rotear uso de planos Free/Pro/Max em nome
  dos usuários; por isso o WWA+ **nunca** usa a assinatura de um usuário para atender outros usuários nem para agentes de negócio.
- A organização pode ser **mais restritiva** que a matriz (ex.: só BYOK da organização, nada de assinaturas pessoais).

## Governança

| Política da organização | Exemplos |
|---|---|
| Harnesses permitidos | Só WWA+ Harness e Claude Code |
| Locais permitidos | Só desktop; ou só WWA+ Cloud na região Brasil |
| Modos de credencial | Só créditos e chaves da organização; proibir assinaturas pessoais |
| Ambientes na nuvem | Tamanho máximo, tempo de hibernação, allowlist de rede, retenção do volume |
| Auditoria | Qual harness, onde, com qual tipo de credencial (nunca o valor), quem ativou a nuvem e de qual dispositivo |

## Experiência (mesma em desktop, web e celular)

```
Novo agente ──► "Quem vai rodar?"  [WWA+ Harness ✓]  [Claude Code]  [Codex]  [Outros…]
           ──► "Onde?"             [Neste computador]  [Meu servidor]  [WWA+ Cloud ✓]
           ──► "Com qual conta?"   [Créditos WWA+ ✓]  [Minha chave de API]  [Entrar na minha assinatura]
           ──► pronto (os padrões já vêm marcados; quem não quer escolher só confirma)
```
- Opções indisponíveis (pela matriz de termos ou pela política) aparecem desativadas com o motivo em uma linha.
- No agente já criado: trocar harness, mover para a nuvem ou trocar a credencial a qualquer momento, inclusive pelo celular.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Escolha de harness, local e credencial em desktop, web e celular; BYOK com cofre; login de assinatura no desktop pelo fluxo oficial (provedores liberados na matriz); WWA+ Cloud com ambientes gerenciados, hibernação e qualquer harness via créditos ou BYOK; matriz de termos configurável |
| **v0.2** | "Continuar na nuvem" com handoff de contexto em ambas as direções; login de assinatura na WWA+ Cloud para os provedores aprovados pelo jurídico; leitura de limites de uso no celular |
| **v1** | Ambiente por agente para políticas rígidas, mais provedores de sandbox, residência de dados por organização em múltiplas regiões |
