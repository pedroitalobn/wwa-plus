# 25 · Engenharia de grafos fácil e lúdica: o Mapa Vivo

> **Engenharia de grafos** é desenhar explicitamente **nós, relações e transições de estado** para que o trabalho e o conhecimento de um
> sistema de IA possam ser consultados. Tem duas metades: o **grafo de conhecimento** (o que os agentes sabem) e o **grafo de orquestração**
> (como eles executam). O desafio é que isso costuma exigir especialista. No WWA+, a empresa constrói os dois **sem saber que está fazendo
> engenharia de grafos**, num **Mapa Vivo** que é fácil, visual e divertido de usar.

## Um mapa, duas lentes

| Lente | O que mostra | Base |
|---|---|---|
| **Conhecimento** | Entidades da empresa (clientes, produtos, contratos, processos, pessoas-chave) e como se ligam, com o recibo de cada ligação | Wiki viva e Modelo Canônico (docs 07 e 24) |
| **Trabalho** | Agentes, Runs, tarefas e dependências, listeners, workflows e o fluxo de eventos ao vivo | Orquestração e plataforma 2027 (docs 09 e 20) |

As duas lentes ficam no mesmo canvas: clicar num cliente mostra o que se sabe dele **e** que agentes estão trabalhando nele agora.

## Construir sem esforço

| Como | O que acontece |
|---|---|
| **Começar pronto** | Modelos por setor (varejo, clínica, contabilidade, SaaS) trazem os tipos de entidade e relação iniciais; nada de desenhar esquema do zero |
| **Agentes propõem** | Ao ingerir documentos, e-mails, ERP e Uniq, agentes extraem entidades e propõem ligações, sempre com o recibo |
| **Arrastar e soltar** | Soltar um arquivo no mapa faz as entidades dele aparecerem e se conectarem |
| **Falar ou escrever** | "O contrato 123 é da Loja X e vence em março" vira nós e ligações; funciona por voz no celular |
| **Workflows descritos** | "Quando um boleto vencer há 3 dias, o agente de cobrança manda lembrete e avisa o gerente" vira código (doc 20) e aparece desenhado no mapa |

## A parte lúdica

### O jardim (metáfora visual opcional)
Coerente com a visão da "base do jardim" (doc 01), o mapa pode ser exibido em **modo jardim** ou em **modo técnico**:

| No jardim | No grafo |
|---|---|
| Plantas | Entidades |
| Raízes | Ligações |
| Água e sementes | Fontes novas (documentos, conversas, dados) |
| Jardineiros | Agentes que mantêm o conhecimento |
| Folhas secas | Páginas desatualizadas |
| Ervas daninhas | Duplicatas e contradições |
| Plantas soltas | Entidades sem ligação |
| Crescimento | Cobertura do Cérebro da Empresa ao longo do tempo |

### Revisão em cartas (5 minutos por dia)
- No celular ou na web, os agentes mostram **cartas** com propostas: "Loja X ↔ contrato 123 (fonte: e-mail de 12/11)".
- Deslizar para **aceitar**, **recusar** ou **corrigir**; cada decisão vira sinal de aprendizado (doc 10) e melhora as próximas propostas.
- Ritual curto ("regar o jardim"), com lembrete opcional; quem revisa vê o impacto ("suas revisões responderam 34 perguntas esta semana").

### Missões
- Metas pequenas e claras que completam o contexto da empresa: "conecte seus 10 maiores clientes aos contratos", "mapeie o processo de
  cobrança", "ensine ao agente as 5 perguntas mais comuns do suporte".
- Barra de progresso do Cérebro por área ("Comercial 72% · Financeiro 40%"), conquistas e progresso do time **opcionais** (sem ranking forçado).

### Explorar e brincar
- **Pergunte ao mapa**: a pergunta acende o caminho de nós e recibos que sustenta a resposta.
- **Linha do tempo**: ver o jardim crescer mês a mês (time-lapse).
- **Zoom**: empresa → área → cliente → conversa.
- **Modo simulação ("e se?")**: soltar um evento de teste (um boleto vencido, um lead novo) e **ver ele percorrer** listeners, agentes e
  aprovações no mapa, antes de ligar em produção.
- **Replay**: assistir a um Run como o replay de uma partida, com cada agente, mensagem e decisão.

## Cuidado de engenharia por baixo

- Tipos de entidade e relação seguem o **Modelo Canônico** (a ontologia); toda ligação tem **recibo** e versão.
- Armazenamento: wiki em markdown (doc 24) + índice de grafo no Postgres; um banco de grafo embutido (ex.: Ladybug, sucessor do Kuzu, MIT)
  pode entrar se o volume exigir. Consultas percorrem o grafo **sem chamar LLM a cada salto**.
- O mapa só aparece onde agrega valor: tarefa avulsa e documento isolado não precisam de grafo, e um workflow desenhado como grafo não é,
  por isso, um grafo de conhecimento.
- Acessibilidade: toda visão do mapa tem uma **visão em lista** equivalente; a gamificação é desligável.
- Bibliotecas de visualização com licença compatível (React Flow, Sigma.js/graphology, Cytoscape.js são MIT); o SDK do tldraw exige licença
  comercial para uso sem marca d'água, então só entra com licença.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Mapa com as duas lentes (conhecimento e trabalho), modelos por setor, propostas de agentes com recibo, revisão em cartas, pergunte ao mapa, visão em lista |
| **v0.2** | Modo jardim, missões e progresso por área, arrastar arquivos, edição por voz, modo simulação, replay de Runs |
| **v1** | Linha do tempo, banco de grafo embutido para grandes volumes, conquistas e progresso do time opcionais |
