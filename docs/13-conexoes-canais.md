# 13 · Hub de conexões: WhatsApp, redes sociais e sites

> No fluxo de onboarding e a qualquer momento depois, o usuário **conecta suas contas e seus sites em poucos cliques** e escolhe quais
> agentes atendem, publicam ou aprendem com cada conexão. Funciona em desktop, web e celular.

> **Infraestrutura existente:** a Uniq.chat já implementa quase todo este hub (WhatsApp oficial com coexistência, canal híbrido,
> whatsmeow, Instagram, Facebook, Telegram, LinkedIn, Kwai, webchat, e-mail, proxies e fila anti-ban por canal). Ver [15](15-uniq-no-fluxo.md):
> se a opção B for aprovada, o hub do WWA+ usa a Uniq em vez de reimplementar canais.

## O que dá para conectar

| Tipo | Conexões | Para quê |
|---|---|---|
| **WhatsApp oficial** | WhatsApp Business Platform (Cloud API) via **Embedded Signup**, inclusive **coexistência** (o mesmo número continua no app WhatsApp Business do celular e ganha a API) | Atendimento, vendas, cobrança, notificações com templates, escala |
| **WhatsApp não oficial** (opcional) | Número pessoal ou do app Business pareado por **QR code**, via serviço baseado em **whatsmeow** | Quem não pode ou não quer usar a API oficial; uso conversacional de baixo volume, com riscos aceitos explicitamente (abaixo) |
| **Meta** | Instagram (DM, comentários, menções), Facebook Messenger e Páginas, tudo num login Meta | Atendimento em DM, resposta a comentários, publicação |
| **Outras redes** | TikTok, LinkedIn (páginas), X, YouTube (comentários), Google Business Profile (avaliações e mensagens), Telegram, Discord | Atendimento, moderação, publicação, reputação |
| **E-mail, SMS e voz** | Gmail/Outlook (OAuth) ou encaminhamento; SMS/RCS; telefonia (v1) | Atendimento e cobrança multicanal |
| **Sites** | Widget de chat (snippet ou plugins), formulários, **site como fonte de conhecimento** (rastreamento), páginas de checkout/agenda | Atendimento no site, captura de leads, respostas fundamentadas |
| **Lojas e CMS** | Plugins/apps para WordPress, WooCommerce, Shopify, Wix, Webflow, Nuvemshop, VTEX, Tray; template do Google Tag Manager | Instalação do widget e acesso a catálogo e pedidos em 1 clique |

Cada conexão tem um **modo**: atender (conversas entrantes), publicar (posts, respostas públicas), ouvir (menções, avaliações) e aprender
(fonte de conhecimento). O usuário liga só o que quer.

## Fluxos plug and play

### WhatsApp oficial (recomendado)
```
"Conectar WhatsApp" ──► Embedded Signup da Meta (login Facebook, escolher ou criar o portfólio)
   ──► usar um número novo  OU  "usar meu número do WhatsApp Business" (coexistência: continua no celular)
   ──► verificação por SMS/ligação ──► pronto: o agente escolhido passa a atender
```
- Templates de mensagem sugeridos pelo Pack e enviados para aprovação da Meta automaticamente.
- O WWA+ respeita a janela de atendimento, opt-in e limites de envio no próprio gateway.
- **Política da Meta (desde 15/01/2026):** assistentes de IA de **uso geral** são proibidos na API do WhatsApp Business; IA aplicada à
  operação da própria empresa (atendimento, FAQ, agendamento, pedidos, suporte) continua permitida. Os agentes de negócio do WWA+ são
  desse tipo; a plataforma não oferece um "assistente genérico" pela API oficial.
- Orçamento de fricção: **≤ 5 min**, sem sair do WWA+ além da janela da Meta.

### WhatsApp não oficial (opcional, por conta e risco do cliente)
```
"Conectar WhatsApp por QR (não oficial)" ──► aviso de riscos + aceite do admin ──► QR code
   ──► escanear em "Aparelhos conectados" no WhatsApp do celular ──► pronto
```
- **Como funciona:** um serviço isolado baseado em [whatsmeow](https://github.com/tulir/whatsmeow) (biblioteca em Go do protocolo
  multidispositivo do WhatsApp Web) roda como **provedor dentro da família de adaptadores de canal**, conversando com o gateway de canais
  por uma interface interna. É a única peça fora de TypeScript, isolada como sidecar (exceção registrada na ADR 037).
- **Onde roda:** na WWA+ Cloud (um processo e um armazenamento de sessão por número, criptografado) ou no host do cliente (desktop/servidor).
- **Licença:** whatsmeow é MPL-2.0 (confirmar na versão usada): pode ser usado comercialmente; alterações nos arquivos da biblioteca
  precisam ser publicadas.
- **Riscos que o cliente aceita explicitamente:**
  - viola os termos de uso do WhatsApp; o número pode ser **banido** sem aviso e a Meta pode bloquear o protocolo a qualquer momento;
  - sem SLA: quebras do protocolo podem parar o canal até haver atualização;
  - não serve para envio em massa nem para marketing.
- **Salvaguardas do WWA+:**
  - **desligado por padrão**; só o admin da organização liga, com aceite registrado em auditoria;
  - uso **conversacional**: responder quem escreveu; sem disparos em massa, sem lista fria, limites conservadores de envio;
  - um número por sessão isolada; credenciais de sessão nunca compartilhadas entre tenants;
  - **caminho de migração** de um clique para a API oficial (coexistência), mantendo histórico e agentes;
  - parceiros white-label e a WWA podem desativar esse canal por região ou plano.

### Instagram e Facebook
```
"Conectar Instagram/Facebook" ──► login Meta ──► escolher contas e páginas ──► escolher modos (DM, comentários, publicar) ──► pronto
```

### Demais redes
Um OAuth por rede, com escolha de modos. Redes com API paga ou restrita (ex.: X) aparecem com o custo/limite explicado antes de conectar.

### Sites
```
"Adicionar ao meu site" ──► informar a URL ──► o WWA+ detecta a plataforma (WordPress, Shopify, Wix, Nuvemshop…)
   ──► plataforma suportada: instalar o plugin/app em 1 clique
   └─► outra: copiar 1 linha de código, ou enviar para o desenvolvedor por e-mail, ou template do Google Tag Manager
   ──► verificação automática da instalação ──► o mesmo site é rastreado como fonte de conhecimento (opcional)
```
- Widget com a marca da empresa (white-label), idioma automático do visitante, captura de leads com consentimento (LGPD/GDPR).
- Orçamento de fricção: **≤ 3 min** com plugin; **≤ 5 min** com snippet.

## Gestão das conexões

| Recurso | Como |
|---|---|
| **Conexão ↔ agente** | Cada conexão aponta para um agente (ou um roteador entre vários, por intenção, idioma ou horário) |
| **Saúde** | Status de cada conexão (ativa, token expirando, número com qualidade baixa, sessão não oficial desconectada) com botão de reconectar |
| **Inbox unificado** | Todas as conversas de todos os canais num lugar, com takeover humano (web e celular) |
| **Publicação** | Calendário e fila de posts gerados por agentes, com aprovação antes de publicar |
| **Permissões** | Quem pode conectar, editar e ver cada conexão segue funções e roles (F2) |
| **Credenciais** | Tokens OAuth no cofre da organização; renovação automática; sessão não oficial criptografada e isolada |
| **Auditoria** | Quem conectou, quando, com qual escopo; aceite de riscos do canal não oficial |

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Hub de conexões; WhatsApp oficial (Embedded Signup + coexistência); **WhatsApp não oficial via whatsmeow** (opt-in); webchat com snippet e plugin WordPress; site como fonte de conhecimento; e-mail; Telegram |
| **v0.2** | Instagram e Facebook (DM e comentários), Shopify, Nuvemshop, Wix, GTM; publicação com aprovação; Google Business Profile |
| **v1** | TikTok, LinkedIn, X, YouTube, SMS/RCS, voz; VTEX, Tray, Webflow; roteador entre agentes por intenção |
