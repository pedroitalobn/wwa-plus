# Jurídico 01 · Termos dos provedores de modelos e agentes

**Status:** rascunho para revisão de advogado (29/11/2026). Não é parecer jurídico.

## Contexto

O WWA+ é um SaaS comercial. O **custo de modelo é do cliente** (ADR 074): cada empresa conecta a própria conta, por **chave de API** ou
por **login na assinatura** do provedor (Claude, ChatGPT, Gemini, Copilot, Cursor e outros). Os agentes podem rodar:

- **no computador do usuário** (WWA+ Desktop), executando o programa oficial do provedor (ex.: Claude Code, Codex CLI);
- **na WWA+ Cloud**, num ambiente isolado e exclusivo do usuário, executando o mesmo programa oficial.

Em nenhum caso a WWA+ lê, copia, transporta ou guarda credenciais de assinatura: o login acontece no fluxo oficial do provedor e o token
fica onde o programa do provedor o guarda (doc 12).

## O que queremos confirmar

Para cada provedor, se cada combinação é permitida:

| # | Combinação | Descrição |
|---|---|---|
| A | Chave de API do cliente, no desktop | O cliente cola a própria chave; o WWA+ a usa só para aquele cliente |
| B | Chave de API do cliente, na WWA+ Cloud | Igual a A, executando em ambiente gerenciado pela WWA |
| C | Assinatura pessoal, no desktop, uso individual | O usuário entra no programa oficial do provedor com a própria assinatura, no computador dele |
| D | Assinatura pessoal, na WWA+ Cloud, uso individual | Igual a C, mas o programa oficial roda no ambiente exclusivo do usuário na nuvem da WWA |
| E | Assinatura pessoal compartilhada com o time | Outras pessoas acionam agentes que usam a assinatura de alguém (**o WWA+ não pretende oferecer**) |
| F | Assinatura em agentes que atendem clientes finais | Ex.: atendimento no WhatsApp usando assinatura pessoal (**o WWA+ não pretende oferecer**) |

## Anthropic (Claude, Claude Code, Claude Agent SDK)

Trechos da página legal do Claude Code (citados pelo projeto OpenBot em `docs/provider-terms.md`, lida em 06/10/2026; **conferir a versão atual**):

- "OAuth authentication is intended exclusively for purchasers of Claude Free, Pro, Max, Team, and Enterprise subscription plans and is
  designed to support ordinary use of Claude Code and other native Anthropic applications."
- "Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use
  API key authentication through Claude Console or a supported cloud provider. Anthropic does not permit third-party developers to offer
  Claude.ai login into their own applications, or to route requests through Free, Pro, or Max plan credentials on behalf of their users."
- "developers may not collect, store, or intermediate Claude.ai credentials or session tokens — sign-in to a Claude account must complete
  through Anthropic's own flow."
- Isso não "prevent[s] an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where
  a platform hosts Claude Code."
- "Advertised usage limits for Pro and Max plans assume ordinary, individual usage of Claude Code and the Agent SDK."

**Nossa leitura preliminar:** A e B permitidas (forma recomendada); C provável, se o login for pelo fluxo da Anthropic no binário não
modificado; D é a dúvida principal (o texto cita plataforma que hospeda o Claude Code, mas proíbe intermediar credenciais); E e F não.

**Perguntas ao advogado:**
1. O WWA+ iniciar o comando de login do Claude Code (que abre a página da Anthropic) conta como "oferecer login do Claude.ai" no nosso app?
2. Em D, o token ficar no volume exclusivo do usuário na nossa nuvem, sem acesso dos nossos serviços, conta como "store or intermediate"?
3. Agentes que trabalham em segundo plano (rotinas) com assinatura pessoal ultrapassam "ordinary, individual usage"?
4. Devemos buscar autorização comercial direta com a Anthropic para C e D?

## OpenAI (Codex, ChatGPT)

**A levantar:** termos de uso do Codex CLI e do login com conta ChatGPT por ferramentas de terceiros; regras para planos Plus, Pro,
Business e Enterprise. Mesmas perguntas 1 a 4 adaptadas.

## Google (Gemini CLI, Gemini API, Vertex)

**A levantar:** termos do Gemini CLI com conta Google, do Gemini API e do Vertex para produtos de terceiros.

## GitHub Copilot, Cursor, xAI (Grok), Mistral, Moonshot (Kimi), outros agentes ACP

**A levantar:** termos de cada CLI quando acionado por outro aplicativo, uso com assinatura individual e uso hospedado.

## Gateways (OpenRouter e similares)

**A levantar:** permissões para o login OAuth do gateway gerar uma chave do próprio cliente usada pelo WWA+ (caminho de menor fricção do
onboarding, doc 11).

## Outros pontos para o mesmo parecer

| Tema | Pergunta |
|---|---|
| WhatsApp não oficial (via Uniq) | Responsabilidades e avisos ao cliente que liga o canal não oficial (doc 13) |
| Política da Meta para IA no WhatsApp | Confirmar que agentes de atendimento e vendas da própria empresa estão permitidos desde 15/01/2026 |
| Extração de leads na web | Limites de raspagem (termos dos sites, LGPD/GDPR, dados pessoais × dados de empresa) (doc 23) |
| Merchant of record | Modelo para parceiros white-label (pendência 4) |
| Planos em dólar para clientes brasileiros | Tributação e emissão de nota para cobrança em USD |

## Saída esperada

Uma **matriz de termos** (provedor × combinação A–F) com o status permitido, permitido com condições ou proibido, que o WWA+ carrega
como configuração (doc 12) e revisa a cada mudança de termos.
