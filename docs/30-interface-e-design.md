# 30 · Interface: design system, agentes animados e stack do front

O WWA+ já nasce com UI moderna e **agentes animados como mascotes**. A base visual não precisa ser escolhida do zero: o **design system
WWA** já existe (o mesmo da marca wwa.today) e define a linguagem, os tokens, os componentes e, principalmente, **os agentes do time**
como personagens vivos. Bibliotecas como o 21st.dev e os componentes de IA entram como **fonte de estrutura**, sempre redesenhadas com os
tokens WWA.

## 1. O estilo: design system WWA

| Item | Definição |
|---|---|
| Filosofia | **Clareza no meio do ruído.** Contenção de keynote da Apple + cinema editorial + retícula de impressão. A IA executa, a pessoa decide |
| Modos | **Roxo** (escuro, violeta-preto, acento lilás `#B9A4FF`) e **Papel** (claro, creme quente, acento violeta `#5B2BD9`), os dois de primeira classe |
| Tipografia | General Sans (400/500) para tudo; **uma palavra em Newsreader itálico** por título, que carrega o sentido; Geist Mono só para rótulos |
| Formas | Cantos suaves (pílula para o que se aperta, 20 para cards, 28 para painéis); o **Ponto** (círculo com a base cortada) em avatares e status |
| Padrões de marca | Losangos (nunca pixels redondos ou quadrados) no logo Órbita, nas retículas e nos corpos dos agentes; gradientes sempre com **grão** |
| Vidro | Cápsula e barras flutuantes em vidro fosco com brilho interno, com moderação |
| Movimento | Uma transição só: **foco** (desfoque de 14px a 0 com opacidade), curva exponencial; respeita `prefers-reduced-motion` |
| Cor | Violeta + cores de status; cada área tem sua cor fixa (rampa OKLCH) usada só em avatar, tag e gráfico |
| Ícones | Família de ícones de vidro WWA (24 ícones, um losango de vidro marca onde o agente age); Phosphor light só para glifos pequenos |
| Pessoas × agentes | Violeta é o agente; laranja opcional (`--human`) só nos momentos em que a pessoa decide (Aprovar) |

O que o design system **proíbe** e que afeta a escolha de componentes: transições de deslizar ou dar zoom, gradientes lisos, emojis na UI,
agentes infantis (boca, braços), robôs e cérebros brilhantes como imagem de IA, mais de um elemento violeta preenchido por região e cores
do espectro como fundo de UI.

## 2. Os agentes animados (os mascotes)

Os mascotes do WWA+ são os **próprios agentes do time**: cada área tem uma forma e uma cor (Chefe é o Cristal, Atendimento o Ponto,
Vendas a Gema, Finanças o Prisma, Marketing a Flor, RH a Gota facetada, e assim por diante, doc [26](26-time-base-de-agentes.md)). O corpo é
feito de milhares de losangos com luz, um visor escuro e **olhos de LED** com **12 expressões**. Isso dá personalidade sem cair no
infantil, e cada agente é reconhecível na hora pela forma e pela cor.

### As expressões contam o estado real

A expressão nunca é enfeite: ela mostra o que o agente está fazendo, ligada ao vocabulário canônico de eventos (doc 09).

| Estado do agente | Expressão | Onde aparece |
|---|---|---|
| Ocioso | Em pausa | Roster, estado vazio |
| Recebendo um pedido | Ouvindo | Conversa, composer em foco |
| Raciocinando | Pensando | Conversa, card da tarefa |
| Chamando ferramenta ou trabalhando | Trabalhando | Card da tarefa, mapa do Run |
| Pediu aprovação | Atento | Inbox, push, card de aprovação |
| Aprovação concedida | Combinado | Card de aprovação |
| Entregou com evidência | Feliz | Contrato de conclusão ENTREGUE |
| Precisa conferir | Focado | PRECISA CONFERIR |
| Bloqueado ou erro | Surpreso | BLOQUEADO, falha |
| Aprendeu algo (ledger) | Inspirado | Ledger "o que aprendi" |
| Agradecimento ou elogio recebido | Grato | Conversa |
| Resultado excepcional (meta batida) | Uau | Painel de ROI |

### Como renderizamos

- Um pacote TypeScript (`@wwa/agents-render`) porta o renderer do design system (`botD`): geometria, luz, losangos, visor e matrizes de LED.
- **Web e desktop:** Canvas 2D por padrão, com `OffscreenCanvas` em worker para não travar a UI; **WebGL** para cenas grandes (hero,
  Mapa Vivo, time inteiro na tela), com o mesmo modelo de pontos. Densidade de pontos pelo tamanho (4200, 2800, 1500).
- **Mobile:** a mesma geometria desenhada com **React Native Skia**, animada pelo Reanimated na thread de UI.
- **Desempenho e acessibilidade:** pausa fora da tela, limite de quadros em listas, versão estática (um quadro) com `prefers-reduced-motion`
  e em listas longas; o avatar sempre tem nome e estado em texto.
- **White-label:** a forma e a cor por área continuam; a marca do parceiro troca logo, acento e fontes da interface.
- Rive e Lottie ficam para peças de marketing; o produto usa o renderer procedural porque ele reage ao estado ao vivo e tem um só código.

## 3. 21st.dev e componentes de IA

### 21st.dev

O [21st.dev](https://21st.dev) é um catálogo de componentes React sobre shadcn/ui, Tailwind e Radix, instaláveis pela CLI do shadcn, e tem
um servidor MCP (21st MCP, antes Magic) para buscar componentes de dentro do editor. Como a nossa base já é Tailwind + shadcn (ADR 004), ele
encaixa direto. Regras de uso:
1. **Fonte de estrutura, não de estilo.** O componente entra no nosso código (`packages/ui`) e é redesenhado com os tokens WWA. Efeitos que
   o design system proíbe (brilhos correndo, letreiros, auroras lisas, cards que inclinam, transições que deslizam) são removidos.
2. **Licença por componente.** Cada componente tem autor próprio: só entra com licença explícita compatível (MIT, Apache-2.0, BSD),
   registrada em `THIRD_PARTY.md` com a origem.
3. **Bom para:** paleta de comandos, tabelas de dados, árvores de arquivos, menus, sidebars, quadros kanban, seletores de data, uploads,
   linhas do tempo, onboarding em passos.
4. **21st MCP só no desenvolvimento.** Ele chama um serviço hospedado com chave de API; serve para nós dois acharmos componentes ao
   construir, nunca no runtime do produto.

### Componentes de IA

| Biblioteca | O que traz | Licença | Uso no WWA+ |
|---|---|---|---|
| **AI Elements** (Vercel) | Conversa, mensagem, composer, raciocínio, chamada de ferramenta, fontes, tarefa, artefato, bloco de código; código copiado para o projeto (modelo shadcn) | Apache-2.0 (conferir o `LICENSE` ao adotar) | **Base das superfícies de conversa**, redesenhada com os tokens WWA |
| **assistant-ui** | Runtime de chat + componentes headless | MIT | Alternativa se precisarmos de um runtime de thread pronto |
| **shadcn/ui** | Primitivos (Radix) e componentes base | MIT | Base de todo o `packages/ui` |

Componentes **próprios do WWA+**, que nenhuma biblioteca tem: card de aprovação (pedido em frase, preço de desfazer, Aprovar e desfazer),
contrato de conclusão (ENTREGUE · PRECISA CONFERIR · BLOQUEADO com a evidência), presença do agente (avatar animado + estado), roster do
time, mapa do Run (DAG com nós congelados e o que falhou), ledger de aprendizado, sinal de conhecimento, card de consumo e custo, seletor de
harness, local e credencial.

### UI gerada pelos agentes

Quando um agente mostra algo além de texto **dentro da conversa** (tabela, formulário, gráfico, aprovação), ele escolhe de um **catálogo
tipado** desses componentes, validado por Zod; nunca HTML livre. Artefatos de tipo e mini apps escritos pelo agente são os níveis 2 e 3 do
doc [31](31-artefatos-e-mini-apps.md): o código do agente só roda no runtime isolado, com capacidades declaradas.

## 4. Stack do front

| Camada | Escolha | Observação |
|---|---|---|
| Web e desktop | **React 19 + Vite** (SPA), a mesma SPA dentro do Electron | ADR 004; sem SSR no app autenticado |
| Rotas e dados | **TanStack Router** (rotas tipadas) + **TanStack Query** | Cliente gerado dos contratos oRPC |
| Tabelas e listas | **TanStack Table** + **TanStack Virtual** | Inbox, logs e tabelas grandes |
| Formulários | **TanStack Form** com os esquemas **Zod** dos contratos | Mesma validação no front e no back |
| Estilo | **Tailwind CSS v4** com os tokens WWA em variáveis CSS (`data-theme` Roxo/Papel + camada white-label) | Um preset em `packages/config` |
| Componentes | **shadcn/ui** (Radix) no `packages/ui`, + 21st.dev curado, + **AI Elements** | Código nosso, não dependência opaca |
| Movimento | **Motion** (motion.dev) para o foco e transições de layout; CSS para micro-interações | Só a transição de foco |
| Agentes animados | `@wwa/agents-render`: Canvas 2D / OffscreenCanvas, WebGL em cenas grandes | Mesmo modelo no mobile com Skia |
| Grafos e fluxos | **React Flow** (xyflow) | Visualizador de workflows, mapa do Run, Mapa Vivo |
| Gráficos | Componente de gráfico do shadcn (Recharts) com as cores por área | Painéis de ROI e consumo |
| Ícones | Ícones de vidro WWA + Phosphor light | Substitui o Lucide padrão do shadcn |
| Fontes | General Sans, Newsreader e Geist Mono **auto-hospedadas** (woff2) | Funciona offline no desktop; licenças conferidas |
| i18n | Mensagens em pt-BR, en e es desde a spec 001 | Moeda, data e número pelo locale do workspace |
| Mobile | **Expo** + **NativeWind** (mesmos tokens) + **Reanimated** + **React Native Skia** | Componentes no estilo shadcn para RN (ex.: react-native-reusables, MIT) |
| Qualidade | **Storybook** com cada componente nos dois modos, regressão visual com Playwright, verificação de acessibilidade (axe) no CI | Portões da spec 001 |

## 5. Regras de produto para a interface

- **Conversa primeiro, terminal nunca no caminho padrão**: criar agentes e workflows é por frase, cartões e prévias (doc [36](36-criacao-fluida.md)); telas de terminal, logs e JSON só no modo desenvolvedor.

- **Denso no produto, arejado no marketing**: grade de 8px; o app usa espaçamentos de 16 e 24, o site 48 e 96.
- **Teste do olhar apertado**: em cada tela, primeiro o título, depois o agente, depois **uma** coisa violeta para apertar.
- **A pessoa decide**: tudo o que o agente quer fazer acima do limite aparece como aprovação com contexto, "Aprovar" e caminho de desfazer.
- **Erro técnico nunca vai para a tela** e todo texto passa pelo i18n.
- **Os dois modos são testados** em toda tela, com palavras longas em português, estados vazios, 100 linhas e movimento reduzido.

## 6. Método de design das telas

Dois métodos enviados pelo dono do produto (30/11/2026), usados com as nossas palavras:
- **Para cada tela nova do produto** (método "frontend design"): antes de codar, um plano curto com cor, tipo, layout em esboço e os
  princípios daquela tela; revisar o plano contra o que seria a versão genérica e mudar o que soar padrão; só então construir, com uma única
  ousadia por tela, o resto quieto. Estrutura visual só quando codifica informação (numeração só para sequência real, rótulos só quando
  ajudam); textos na voz de quem usa, verbo ativo, a mesma palavra do botão ao aviso; erro diz o que houve e como resolver; estado vazio
  convida a agir; piso de qualidade sem anúncio (responsivo até o celular, foco visível, movimento reduzido, contraste).
- **Para criar uma linguagem visual nova** (método "innovative UX designer"): dez direções só com tipografia, cor chapada e espaço, vistas
  antes de explicadas, decisão humana explícita de travar uma, e só então a produção. **Não se aplica às telas do WWA+**, que já seguem o
  design system WWA travado pelo dono do produto. Serve para: campanhas e peças de marketing da WWA; a marca de parceiros white-label que
  ainda não têm identidade; e uma skill da Galeria para a área de Marketing dos clientes criarem a própria linguagem visual (doc 23).
- Um alerta do primeiro método que conversa com o nosso design system: ele lista fundo creme perto de `#F4F1EA` com serifa de display como
  traço comum de páginas geradas por IA. O modo Papel usa exatamente esse creme e o itálico Newsreader. Como a regra é que a decisão
  explícita da marca vence, o design system fica como está; o cuidado é usar a assinatura WWA com intenção (uma palavra em itálico por
  título, losangos, grão) e não deixar as telas virarem a versão genérica dessa estética.

## 7. Referências de componentes a avaliar

Enviadas para o chat e a atividade dos agentes; a leitura ficou pendente porque a rede desta sessão não alcançou os sites:
[agent-activity de Mikkel Manniche](https://mikkelmanniche.dk/en/lab/ui/agent-activity), [Watermelon UI](https://ui.watermelon.sh/home),
[spell.sh](https://spell.sh/) e [LiveKit Agents UI](https://livekit.com/products/agents-ui) (componentes de interface para agentes de voz).
Entram como **fonte de estrutura**, como o 21st.dev: código só com licença compatível e registrado, redesenhado com os tokens WWA, para a
conversa, os passos de ferramenta, o progresso narrado, a fila de mensagens e a interface de voz (specs 120, 152 e 155). Do LiveKit Agents UI
já entra o visualizador de áudio em grade, redesenhado com losangos da marca (doc [40](40-voz-e-motor-de-fala.md)).

### Agents Kit: o catálogo, e as fontes de onde pegamos

O [Agents Kit](https://agents-ui.github.io/agents-kit/components#tool-chips) (v0.3) é o catálogo mais completo de componentes de interface
para agentes: mensagens, chips de ferramenta, aprovações, composer, raciocínio, voz (sessão, controles, transcrição, visualizadores),
respostas geradas em estados pronto, carregando e erro, e exemplos completos de chat, voz e código. **A licença do Agents Kit é não
comercial**, então o WWA+ usa o catálogo como referência e busca cada componente **direto na fonte original**, que tem licença permissiva:

| Família | Fonte original | Licença | Uso no WWA+ |
|---|---|---|---|
| Chips de ferramenta e interações de agente | Beautiful UI (`slev12397/beautiful-ui`) | MIT | Passos de ferramenta e progresso narrado (specs 120 e 152) |
| Elementos de conversa e de workflow | AI Elements (Vercel) | Apache-2.0 | Base da conversa (já previsto acima) |
| Primitivos de chat | Prompt Kit (`ibelick/prompt-kit`) | MIT | Composer, mensagens, carregamento |
| Componentes de agente | beUI (`starc007/ui-components`) | MIT | Cartões e estados de agente |
| Voz: sessão, controles, transcrição, visualizadores | LiveKit `components-js` (pacote shadcn) | Apache-2.0 | Interface de voz e visualizador em grade de losangos (doc 40); **fora**: o componente Aura, que tem licença PolyForm Non-Resale |
| Voz: botão, seletor de voz, entrada de fala, forma de onda | ElevenLabs UI | MIT | Ditado e seletor de voz (spec 155) |
| Indicadores de pensamento | Thinking Orbs (Libraries.dev) e BoardUI | MIT | Só como referência de estados; no WWA+ quem pensa é o agente animado |
| Orbes em shader | OrbKit | MIT (exceto os shaders de terceiros, não comerciais) | Só referência de comportamento (estados e volume); a identidade continua nos losangos e nos agentes do design system |

Tudo entra redesenhado com os tokens WWA, registrado em `THIRD_PARTY.md` com a revisão de origem, sem efeitos que o design system proíbe.
Em avaliação: [AffectUI](https://www.affectui.com/) (a leitura ficou pendente pela rede desta sessão; licença a conferir).

## Ordem de construção

| Spec | O quê | Etapa |
|---|---|---|
| 118 | **Design system WWA no código** (`packages/ui` com tokens Roxo/Papel e camada white-label, shadcn redesenhado, AI Elements, ícones de vidro, fontes auto-hospedadas, Storybook e regressão visual) | E1 (base) · E6 (completo) |
| 119 | **Agentes animados** (`@wwa/agents-render` web e mobile, 18 formas, 12 expressões ligadas aos estados reais, versão estática e de movimento reduzido) | E5 |
| 120 | **Componentes próprios e UI gerada** (aprovação, contrato de conclusão, presença, roster, mapa do Run, ledger, consumo; catálogo tipado para UI gerada pelos agentes) | E4–E6 |
