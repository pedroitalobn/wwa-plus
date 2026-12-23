# 99 · Perguntas pendentes (para o final)

Lista única das decisões e informações que dependem do dono do produto. Atualizada a cada nova referência.

## Abertas

| # | Pergunta | Explicação | Origem |
|---|---|---|---|
| 4 | **Merchant of record** dos parceiros white-label | Quem aparece como **vendedor oficial** na fatura do cliente final e responde por impostos, estornos e chargebacks quando um parceiro revende o WWA+: (a) a **WWA** vende e repassa comissão ao parceiro, ou (b) o **parceiro** vende com a própria conta de pagamento e paga a WWA no atacado. Recomendação: (a) no início, por ser mais simples e seguro | ADR 024 |
| 8 | **Aprovar a ADR 099** (raspagem com Crawl4AI num worker Python) | O motor de raspagem é Python; para aceitar proxy por workspace ele roda num **worker próprio** (`apps/scraper`), a única parte do produto fora do TypeScript. Já está implementado como primeira fatia (spec 156); a ADR fica "Proposta" até você aprovar | Pedido de raspagem com proxies (doc 41) |
| 9 | **CloakBrowser: usar e em que termos** | O código do wrapper é MIT, mas o **Chromium modificado exige chave de licença** (gratuita: uma sessão por vez; escala no plano Pro pago) e o propósito dele é passar por sistemas antirrobô. Proposta: motor opcional, desligado por padrão, com a chave do **cliente** e aceite de termos pelo admin (como o WhatsApp não oficial). Opções: (a) assim, (b) também oferecer uma licença Pro da WWA cobrada em créditos, (c) não oferecer | Doc 41 |
| 10 | **Revisão jurídica da raspagem** | Termos de uso para raspagem e proxies (responsabilidade do cliente, `robots.txt`, dados pessoais na LGPD e na GDPR), para o advogado junto com o rascunho de [juridico/01](juridico/01-termos-dos-provedores.md) | Doc 41 |
| 11 | **Apps OAuth do Google e da Microsoft** | O login com Google e Microsoft (feature E1-005) precisa de um app OAuth em cada provedor, criado na conta da WWA: Google Cloud Console (tela de consentimento + credencial "Aplicativo da Web") e Microsoft Entra ID (registro de aplicativo multilocatário). Preciso do **ID e do segredo do cliente** de cada um, configurados como segredos do ambiente (nunca no repositório), e dos endereços de retorno `https://<domínio>/api/auth/callback/google` e `.../microsoft`. O código fica pronto sem isso; a E1-005 só passa quando o login com Google for verificado | Spec 003 |
| 12 | **Provedor de e-mail de produção** | Escolhido pelo dono do produto em 02/12: **Maileroo, pela API** (`WWA_MAILEROO_API_KEY`), com SMTP genérico como alternativa (`WWA_SMTP_URL`). Falta criar a conta, verificar o domínio `wwa.plus` (SPF, DKIM e DMARC) e gerar a chave de envio. O formato da API v2 (`POST https://smtp.maileroo.com/api/v2/emails`, cabeçalho `X-API-Key`) veio do SDK oficial e de um transporte de código aberto, porque o site da Maileroo está fora da rede deste ambiente; confirmar no primeiro envio real | Spec 003 |
| 15 | **Aprovar a ADR 100** (hosts compartilhados, VPS e Auditoria e Uso) | O plano está no doc 42 e entrou nas features E3-009, E3-010 e E6-009; a ADR fica "Proposta" até você aprovar. Construção depois do harness básico (E3-001) | Pedido do dono do produto em 01/12 |
| 16 | **Celular nativo para aprovar (E4-004)** | A fila de atenção só passa com "aprovar pelo celular": o app Expo (`apps/mobile`, specs 039–040) com push com ações e Live Activity. Isso precisa de **conta Apple Developer, projeto Firebase (FCM) e conta Expo (EAS)** da WWA, com as chaves como segredos do ambiente. Opções: (a) criar as contas e seguir com o app nativo; (b) aceitar no v0 o celular pelo navegador (web responsivo instalável, sem push nativo) e deixar o app para depois. Recomendação: (b) agora, (a) antes do lançamento. **A opção (b) está pronta e testada** (spec 135): a fila some das duas telas em segundos e o app se instala na tela inicial. Se você confirmar (b), a E4-004 passa | Feature E4-004 |
| 17 | **Deploy no Dokploy** | Pronto para você: `Dockerfile`, `compose.prod.yaml`, `.env.production.example` e o guia [deploy-dokploy.md](deploy-dokploy.md). Testado aqui com o compose de produção (imagens construídas, migrações, API saudável, cadastro com e-mail por SMTP, confirmação e onboarding). O deploy em si é seu; ficam fora desta versão o raspador, o backoffice e a Stripe | Pergunta do dono do produto em 01/12 |
| 18 | **Chave de um provedor de modelo de IA** | O harness, as filas, os portões e o contrato de tarefa já rodam com o modelo simulado, mas o que depende da inteligência do modelo só passa com um modelo de verdade: E2-002 (conectar a conta de modelo), E2-003 (gateway e times de modelos), E2-005 (API de tarefas), E2-006 (servidor MCP do WWA+: pronto, falta a tarefa com modelo de verdade), E2-008 (uso por provedor), E3-005 (Cérebro: pronto, falta medir a leitura de documentos comuns com modelo de verdade), E3-006 e E3-007 (curador, revisão cruzada), E5-001 (time base: pronto, falta ver o Chefe dividir com modelo de verdade), E5-002 (criar agente em conversa), E6-001 (workflow em linguagem natural: pronto, falta ver o modelo montar os passos de um texto livre) E6-004 (regras da empresa: prontas, falta ver o modelo ler regras livres e passar pelo Laboratório) e E6-010 (o agente usa o que guardou: pronto, falta ver o modelo decidir o que anotar). Preciso de uma chave de teste (OpenAI ou Anthropic) cadastrada como segredo do ambiente, nunca no repositório nem no chat. **Atualização de 21/12/2026:** o caminho inteiro está pronto e testado com um fornecedor de teste (chave conferida, curadoria, conversa, custo); a chave também pode ser conectada direto na tela Modelos do WWA+ publicado | Features E2, E3, E5 e E6 |
| 19 | **Fontes do Batedor em produção** | O Batedor sob demanda (E5-004, spec 149) já busca em registros de skills configurados (`WWA_SKILL_REGISTRIES`, índices JSON) e passa licença, segurança e conversão; foi verificado com um registro de teste. Para buscar no mercado de verdade preciso saber **quais fontes usar** (skills.sh, agentskills.io, busca do GitHub por `SKILL.md`, registro oficial de MCP) e, para o GitHub, um **token de leitura** cadastrado como segredo do ambiente. Não bloqueia o v0 | Feature E5-004 |
| 20 | **Conta Uniq de teste para a integração (E4-001)** | A integração é por API, webhooks e MCP, sem código da Uniq (AGENTS.md). Para "conectar por OAuth, receber um WhatsApp de teste e ver o agente responder" preciso de: um **app OAuth da WWA na Uniq** (ID e segredo do cliente, como segredos do ambiente), um **workspace Uniq de teste com um canal de WhatsApp** que eu possa usar, e o host da API da Uniq liberado na rede do ambiente. E4-002 e E5-009 também dependem disso (o áudio chega pelo WhatsApp) | Feature E4-001 |
| 21 | **Composio e Pipedream (E4-006)** | O adaptador e a tela de consentimento com a marca precisam de uma **conta em cada um**, a **chave de API** (segredo do ambiente) e, para a tela com a marca WWA+ ou do parceiro, as **configurações de autenticação próprias** (apps OAuth da WWA nos provedores que forem aparecer, começando pelo Google). Pergunta: começar pelos dois ou só pelo Composio no v0? Recomendação: só Composio no v0 | Feature E4-006 |
| 22 | **Onde roda o motor de fala (E4-002 e E5-009)** | A ADR 098 aprovou o motor próprio (doc 40: Whisper para transcrever e síntese de voz própria). Falta decidir **onde roda e com que modelo**: (a) worker Python com faster-whisper `small` em CPU e Piper para a voz, no mesmo servidor (sem GPU, alguns segundos por áudio curto); (b) servidor com GPU para Whisper `large-v3` e uma voz mais natural. Nos dois casos preciso de liberação para **baixar os pesos dos modelos** (Hugging Face) na rede do ambiente. Recomendação: (a) no v0 | Features E4-002 e E5-009 |
| 23 | **Canal do código de entrada por celular (spec 164)** | **Decidido em 2026-12-09: WhatsApp pela Uniq.** Adaptador `phone/uniq-whatsapp` pronto (modelo de autenticação pela API pública da Uniq, ligado por `WWA_UNIQ_*`). Falta para ligar em produção: a chave de API da Uniq, o id do canal de WhatsApp oficial e o nome de um modelo de Autenticação aprovado pela Meta nesse canal, nos segredos do Dokploy; e um envio real para conferir (E1-009). SMS fica como reserva, se um dia for preciso | Spec 164, feature E1-009 |
| 24 | **Suíte oficial do UHP (E2-005)** | A API de tarefas está pronta e passa na nossa suíte de conformidade, mas a ADR 078 pede a suíte do próprio UHP. Ela fica no repositório `HarnessRouter/harnessrouter` (Apache-2.0), e o acesso de leitura a ele foi recusado nesta sessão. Preciso que você libere esse repositório para eu ler o padrão e rodar a suíte contra a nossa API | Feature E2-005, ADR 078 |

## Referências que não consegui ler



| # | Referência | O que fazer |
|---|---|---|
| 5 | Post do X: https://x.com/ethanlinai/status/2126982898209481103 | Colar o texto ou um print |
| 6 | memcontext.in (sem link; não encontrado nas buscas) | Enviar o link do site ou do repositório |
| 7 | "Inspector" do Zenox (sem link; o Zenox publica Explorer, Librarian, Oracle e UI Planner) | Dizer de onde veio ou mandar o link |

## Para fazer quando você der o comando

- Construção: começa pela etapa **E1** (spec 001 → `/speckit-plan` → `/speckit-tasks` → código), quando você encerrar as referências.
- Jurídico: rascunho em [juridico/01-termos-dos-provedores.md](juridico/01-termos-dos-provedores.md) (aprovado preparar; falta revisão de advogado).

## Resolvidas em 30/11/2026

#13 e #14 (E2-001): catálogo de planos aceito como proposto (**Free** US$ 0, 100 créditos, 1 organização, 3 pessoas, 2 agentes, bloqueia
ao esgotar; **Pro** US$ 29, 2.000 créditos, 3 organizações, 10 pessoas, 10 agentes; **Business** US$ 99, 10.000 créditos, 10 organizações,
50 pessoas, 50 agentes), ajustável no backoffice depois. Pagamento em USD pela **Stripe**, atrás do orquestrador multi-provedor (ADR 024).
Falta só a chave de teste: o dono do produto a cadastra como segredo de rede do ambiente (`api.stripe.com`); até lá a E2-001 não passa.

ADR 098 (motor de fala próprio) aprovada. Comando para construir dado: a construção começou pela feature E1-001 (spec 001).

ADRs 078 a 097 aprovadas em bloco (UHP, doutrina harness/loop/grafo, fonte única com adaptadores, selo Verificado, servidor MCP na E2,
fábrica de conhecimento, interface WWA, artefatos e mini apps, Time ao vivo, Gateway MCP, times de modelos e revisão cruzada, agentes como
membros, fila de atenção e Ilha, Galeria única, criação fluida, Ajustes por hierarquia, sala limpa, OpenMausBot como base candidata, Batedor
e lições do OpenBot).

## Resolvidas em 29/11/2026

Blog completo da HF sobre harness adapters (texto recebido; doc 18 atualizado) · 1. MVP núcleo primeiro (etapas E1–E6 no doc 03) · 2. Time: dono do produto + Claude, etapa a etapa, padrão enterprise (ADR 075) ·
3. Modelo por conta do cliente; planos Free + pagos em USD (ADR 074) · 4. ADRs propostas aprovadas em bloco · 5. t3code: só os pacotes ·
6. Construção começa ao comando, após as referências · 7. Documento jurídico: preparar (rascunho criado) · 9. Transversais: três novas
silhuetas (doc 26).

Antes: post sobre graph engineering (doc 25) · "suportar jev" = Jev e modelos de decisão (doc 22) · post do Clement Delangue (doc 18) ·
TypeScript em tudo · MVP em frentes · t3code como base · harness a partir do Hermes · WhatsApp não oficial via Uniq · produto global ·
Uniq integrada, nunca fundida.
