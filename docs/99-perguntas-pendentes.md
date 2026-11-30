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
| 12 | **Provedor de e-mail de produção** | Confirmação de conta, redefinição de senha e avisos precisam de um serviço de envio. Opções: Resend, Amazon SES, Postmark ou SMTP próprio. Em desenvolvimento usamos uma caixa de saída local; a troca é só um adaptador | Spec 003 |
| 13 | **Catálogo de planos (números)** | A decisão de 29/11 fixou "Free + pagos em USD", mas não os números. Para a E2-001 preciso, por plano: nome, preço mensal em USD, créditos de plataforma inclusos por ciclo e limites (assentos, organizações, workspaces, agentes). Proposta para começar (ajustável no backoffice depois): **Free** US$ 0, 100 créditos, 1 organização, 3 pessoas, 2 agentes; **Pro** US$ 29, 2.000 créditos, 3 organizações, 10 pessoas, 10 agentes; **Business** US$ 99, 10.000 créditos, 10 organizações, 50 pessoas, 50 agentes. Também: o Free bloqueia ao esgotar (proposta) ou permite excedente? | Spec 005, feature E2-001 |
| 14 | **Provedor de pagamento em dólar e conta de teste** | Assinar um plano pago "em ambiente de teste" (E2-001) precisa de uma conta real em modo teste. Proposta: **Stripe** para USD (cartão), com o orquestrador multi-provedor da ADR 024 pronto para Asaas/Pagar.me (PIX, boleto) depois. Preciso da **chave secreta de teste** (`sk_test_…`) e do **segredo do webhook** de teste, configurados como segredos do ambiente (nunca no repositório nem no chat) | Spec 005, ADR 024 |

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
