# 40 · Voz nos agentes e o motor de fala próprio

Voz é parte do dia a dia das empresas, principalmente no Brasil, onde clientes e equipes mandam **áudio no WhatsApp** o tempo todo. O
WWA+ tem um **motor de fala próprio**: transcrição (fala → texto) com Whisper rodando na nossa infraestrutura e síntese (texto → fala)
com modelos abertos, além de poder usar a **conta de modelo que a pessoa conectou ao agente** quando ela preferir.

## Onde a voz aparece

| Uso | Como | Fase |
|---|---|---|
| **Áudios recebidos nos canais** | Áudio de cliente no WhatsApp (pela Uniq), Telegram e afins é transcrito e o agente responde ao conteúdo; a transcrição fica na conversa | MVP (E4) |
| **Ditado** | Botão de microfone no campo de mensagem (web, desktop e celular) para falar em vez de digitar com qualquer agente | MVP (E5) |
| **Respostas em áudio** | O agente responde com áudio no WhatsApp quando o cliente mandou áudio ou quando a área prefere, com a voz configurada (doc 06 F8) | MVP (E5) |
| **Conversa por voz com o agente** | Falar e ouvir ao vivo, com apertar para falar, interrupção e o agente animado reagindo (Ouvindo, Pensando, doc 30) | v0.2 |
| **Reuniões e ligações** | Transcrever reuniões e chamadas enviadas ao agente, com separação de quem falou, para resumo, tarefas e o Cérebro | v0.2 |
| **Falar com o WWA+** | Perguntar em voz alta o que os agentes estão fazendo (doc 19), também pela Ilha (doc 35) | v0.2 |
| **Telefonia** | Agentes que atendem e fazem ligações (SIP e WebRTC) | v1 |

## De onde vem o motor: três caminhos

| Caminho | Quando | Quem paga |
|---|---|---|
| **Motor WWA+** (padrão) | Transcrição com **Whisper** servido na nossa nuvem (GPU, em lotes e em tempo real), com detecção de voz para cortar silêncio; síntese com modelos abertos de licença permissiva | **Créditos de plataforma** (minuto de voz na tabela de tarifas, doc 06 F4), com uma franquia mensal por plano |
| **Conta conectada ao agente** | A pessoa escolhe usar o provedor da credencial daquele agente (por exemplo, a transcrição ou a voz em tempo real do provedor da chave de API dela, ou uma conta de voz como ElevenLabs) | **A conta do cliente**, como o resto do custo de modelo (ADR 074) |
| **No aparelho** (desktop) | Whisper rodando localmente no computador da pessoa, sem enviar áudio para fora | Ninguém; mais privado |

- A escolha é por **workspace** (padrão) e pode mudar **por agente**; o roteamento passa pelo model gateway e pelo catálogo de modalidades
  (doc 06 F9), e o painel de uso (doc 37) mostra os minutos por caminho.
- Login por **assinatura** de um provedor só é usado para voz quando os termos daquela assinatura permitem (matriz de termos, doc 12);
  senão, o WWA+ cai para o motor próprio e avisa.
- Se o caminho escolhido falhar ou estiver no limite, o motor WWA+ assume como reserva, se a organização permitir.

## Como a voz aparece na tela

- **Visualizador em grade de losangos**: quando o agente ouve, pensa ou fala, uma grade de **losangos da marca** reage ao áudio (volume e
  frequência), no mesmo vocabulário dos olhos de LED dos agentes (matrizes de losangos, doc 30). Ponto de partida: o componente de
  visualizador de áudio em grade do **LiveKit Agents UI** (instalável pelo registro do shadcn,
  `pnpm dlx shadcn@latest add @livekit/agents-ui-agent-audio-visualizer-grid`), redesenhado: células em losango em vez de quadrados ou
  círculos, cor da área do agente, estados ouvindo, pensando e falando ligados às expressões, e versão parada com movimento reduzido.
- Licença conferida na spec 155 antes de entrar no código (componente registrado em `THIRD_PARTY.md`, como toda fonte de estrutura).
- Transcrição ao vivo abaixo do visualizador, com o texto marcado como transcrição.

## Por que ter o motor

- **Custo**: áudio de cliente é volume alto; transcrever na nossa GPU sai bem mais barato que API por minuto, e isso vira franquia no plano.
- **Privacidade e residência**: o áudio fica na nossa nuvem (na região da organização, doc 14) ou no aparelho; nada vai a terceiros sem a
  organização escolher.
- **Qualidade em português**: podemos ajustar o motor com vocabulário da empresa (nomes de produtos, siglas, gírias regionais) e, com
  consentimento, melhorar a transcrição com o próprio uso (doc 18).
- **Independência**: voz funciona mesmo quando a conta de modelo do cliente não tem modalidade de áudio (muitos provedores de texto não têm).

## Componentes e licenças

- **Transcrição**: Whisper (código e pesos MIT) servido com implementações otimizadas de licença MIT; modelos alternativos de licença
  permissiva podem entrar no mesmo adaptador depois de medidos no benchmark de fala em pt-BR, en e es.
- **Detecção de voz**: modelo leve de licença MIT para cortar silêncio e segmentar.
- **Síntese**: modelo aberto com pesos de licença permissiva (Apache-2.0 ou MIT) e vozes prontas por idioma; nada de componente GPL no
  produto. Vozes premium vêm pela conta conectada (ElevenLabs e afins).
- **Separação de quem falou** (reuniões): só com modelos cuja licença permite uso comercial, conferida na spec.
- Tudo atrás da interface de adaptadores (ADR 011), como os outros provedores.

## Cuidados

- **Voz é dado pessoal**: aviso de gravação onde a lei pede, retenção configurável, "esquecer" do titular apaga áudio e transcrição.
- **Clonar voz** (a voz da marca ou de uma pessoa) só com consentimento escrito de quem empresta a voz e contrato; nunca a partir de áudios
  de clientes.
- Transcrição marcada como transcrição: o agente trata o texto como dado vindo do cliente (conteúdo não confiável, doc 33).
- Erro de transcrição em algo que importa (valor, endereço, data) faz o agente **confirmar com o cliente** antes de agir.

## Ordem de construção

| Spec | O quê | Fase |
|---|---|---|
| 154 | **Motor de fala WWA+** (Whisper na nossa GPU em lote e tempo real, detecção de voz, síntese aberta, vocabulário da empresa, roteamento entre motor próprio, conta conectada ao agente e aparelho, franquia por plano, uso no painel) | MVP (E4 transcrição · E5 síntese) |
| 155 | **Voz nos agentes** (áudios dos canais, ditado, respostas em áudio; depois conversa ao vivo, reuniões e ligações, Falar com o WWA+, Whisper local no desktop) | MVP (E4–E5) · v0.2 · v1 |
