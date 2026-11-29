# 19 · Multiplayer: o time trabalha junto com os agentes

> **Diferencial:** no WWA+ agentes não são ferramentas individuais. Pessoas do mesmo time ou departamento **compartilham sessões,
> agentes, skills, Runs, constituições e entregáveis**, assistem ou dirigem o trabalho dos agentes juntas, passam o trabalho adiante e
> veem quem está gastando o quê. Modelo de referência: **Polaris** ([plrs.sh](https://plrs.sh/), "a nova casa do seu time para agentes na
> nuvem"), adaptado de agentes de código para **qualquer área da empresa**.

## O que é compartilhável

| Item | Escopo de compartilhamento | Ações |
|---|---|---|
| **Sessões** (o trabalho de um agente) | Pessoa, time, departamento, organização | Assistir, dirigir, comentar, passar a posse, bifurcar |
| **Agentes** | Time, departamento, organização, Enterprise | Usar, clonar, sugerir mudança, publicar no catálogo |
| **Skills e playbooks** | Time → organização | Usar, bifurcar e melhorar, publicar com revisão |
| **Runs e fluxos** (docs 09) | Time → organização | Reaproveitar como modelo |
| **Constituições e políticas** (doc 18) | Camadas da organização | Herdar, propor ajuste |
| **Entregáveis e artefatos** | Quem participa da sessão | Revisar, anotar, aprovar |
| **Quadros brancos** | Sessão | Desenhar junto com o agente |

Tudo segue funções, roles e as regras de visibilidade de time e departamento (F2/F3, doc 06): o padrão é **o time vê o trabalho do time**;
o departamento vê o dos seus times; compartilhar além disso é explícito.

> A biblioteca do time e da Enterprise aparece na **Galeria** ([23](23-galeria-skills-e-agentes.md)) com o selo "Da sua empresa".

## Sessões multiplayer

| Recurso | No WWA+ |
|---|---|
| **Compartilhar a sessão** | Colegas **assistem** ou **dirigem** (mandam mensagens e decisões ao agente), conforme a permissão |
| **Passar a posse** | Um colega vira dono e o trabalho continua com as **assinaturas, chaves e acessos dele** (doc 12); nada da pessoa anterior é levado junto |
| **Autoria em cada mensagem** | Toda mensagem mostra quem enviou, e **o agente sabe quem está falando** (identidade e permissões entram no contexto; vale a interseção de permissões) |
| **Threads privadas** | Discussão entre pessoas em qualquer mensagem; o agente **só vê quando alguém envia** para ele |
| **@menção** | Mencionar um colega coloca a sessão na lista dele |
| **Esperando por quem** | Todos veem de quem o agente está esperando resposta ou aprovação |
| **Notas em qualquer coisa** | Clicar num elemento de uma prévia, proposta, página ou documento e deixar uma nota para o agente |
| **Bifurcar** | Copiar a sessão de um colega para a própria máquina e as próprias assinaturas |
| **Takeover do admin** | Admin assume uma sessão quando o dono está fora (com motivo e auditoria) |
| **Quadro branco ao lado** | Pessoas e agente desenham no mesmo quadro (planos, fluxos, organogramas) |
| **Consumo por pessoa** | Quem está gastando o quê, por pessoa, time, departamento e agente |
| **/recap com fontes** | Resumo do que aconteceu, com links para os trechos da conversa (para quem chega depois) |

## Agentes que trabalham como colegas (o que falta incorporar)

Muito do Polaris já está no plano (harnesses reais, sub-agentes entre harnesses, steering, perguntas sem parar o trabalho, revisor de
ações arriscadas, Context Fabric). O que entra agora:

| Recurso | No WWA+ |
|---|---|
| **Pool de contas com failover** | Várias chaves/contas por provedor; ao bater o limite, o turno continua em outra. Com **chaves da organização** sempre; com assinaturas pessoais só da mesma pessoa e se a matriz de termos permitir (doc 12) |
| **Começar na nuvem a partir do computador** | Do Claude Code ou Codex no notebook, mandar uma sessão para a WWA+ Cloud (via MCP/CLI) e depois **puxar de volta** para continuar localmente |
| **Conversas laterais** | Perguntar sobre o trabalho enquanto o agente continua |
| **Check-ins** | "Confira em 2 horas se o cliente pagou", "veja o estoque amanhã às 8h" |
| **Vigiar** (watch) | O agente e o ambiente dormem e acordam quando o evento acontece: pagamento compensado, aprovação dada, cliente respondeu, ticket mudou, relatório ficou pronto |
| **Sugestões da próxima mensagem** | Tab aceita |
| **Compactação antes do cache expirar** | O harness compacta no momento em que o cache de prompt ia vencer, para não pagar o contexto inteiro de novo |
| **Uso e renovação de cada assinatura** | Limites e horários de reset visíveis |
| **Falar com o WWA+** | Perguntar em voz alta o que as sessões estão fazendo |

## Entregáveis e revisão (o "PR" das áreas de negócio)

| Recurso | No WWA+ |
|---|---|
| **Entregável numa aba ao lado da sessão** | Proposta, contrato, campanha, relatório, planilha, página: aprovar ou publicar dali, ou pedir ao agente que resolva o que bloqueia |
| **Comentários por trecho** | Comentar qualquer linha de um documento, plano ou rascunho; o comentário volta direto ao agente |
| **Rastreabilidade** | Todo entregável aponta para a sessão que o produziu |
| **"Tudo que envolve você"** | Uma lista única de entregáveis e aprovações pendentes em todas as organizações |
| **Aba de artefatos** | Tudo que o agente produziu: documentos, páginas, imagens, vídeos, gráficos |
| **Transcript visual** | Protótipos e páginas em HTML com clique para anotar; gráficos, tabelas e diagramas no próprio texto; imagens e vídeos em vez de muros de texto |

## O agente opera o próprio WWA+

- Comandos em linguagem natural: "arquive as concluídas, fixe esta, adie aquela até segunda", "organize minhas sessões por cliente",
  "mude o tema", "mostre o que terminou enquanto eu estava fora".
- Precisa de uma chave, um servidor MCP ou uma skill? O agente mostra um **cartão** e a pessoa confirma (nunca instala sozinho).
- Escreve os scripts de preparação para todo ambiente novo já começar pronto (doc 11).
- Rascunha o relato de bug quando algo no WWA+ quebra.

## Ambientes (complementos ao doc 12)

- Um ambiente completo por trabalho (terminal, arquivos, navegador, desktop), **várias sessões no mesmo ambiente** quando fizer sentido.
- Dorme quando ocioso e acorda com uma mensagem; **cobra só enquanto acordado**.
- **CPU e memória ajustáveis com o ambiente rodando**; se a memória estiver acabando, a sessão oferece dobrar.
- Prévias do que o agente está rodando, por link.
- Usar o **computador do usuário como ferramenta** (ex.: rodar algo que só existe no Mac dele), com aprovação, via relay.

## Chaves e rede (reforço de segurança)

- **Chaves de API nunca chegam ao ambiente**: o agente recebe um marcador, e a chave real é **inserida na saída** por um proxy de rede do
  WWA+. Nem o agente nem o código que ele executa conseguem ler a chave.
- **Credenciais curtas** para nuvens (ex.: AWS) e **aprovação de um colega** para qualquer coisa que altere produção.
- **Chaves do time**: adicionadas uma vez, com escolha de quem pode usar, nunca exibidas de novo.
- Ambientes podem entrar na rede privada da empresa (ex.: Tailscale), além do Connector (doc 07).

## Organização das sessões (vocabulário preciso)

Inspirado no Agent of Empires, com regras exatas de interação entre estados:

| Estado / ação | Significado |
|---|---|
| **Fixar** | Sobe a sessão (e as do mesmo workspace) para o topo; cancela arquivar, ignorar e adiar |
| **Adiar** | Esconde até uma data; volta sozinha |
| **Arquivar** | Esconde, restaurável |
| **Lixeira → Purge** | Exclusão restaurável; purge destrói de vez (com regras de retenção e LGPD) |
| **Ignorada** | Sessão **gerida por outra sessão ou agente**: fica viva e na lista, mas fora da atenção; recusa mensagens que não venham de pessoas até ser retomada |
| **Sessão gerida** | Tem um pai (`parent_session_id`) que a criou ou conduz |
| **Fork** | Nova sessão a partir da conversa de outra |
| **Avulsa** (scratch) | Sessão sem projeto/cliente, em diretório temporário |
| **Não lida** | Mudou desde a última vez que você olhou |
| **Renomear automaticamente** | Título derivado do trabalho do agente (desligável) |

## Do seu jeito

- Temas, papéis de parede, largura da sessão; **seções próprias na barra lateral** (ordenar, filtrar, agrupar); status com marcas e cores próprias.
- Atalhos remapeáveis (segurar Cmd mostra todos); **Cmd+K**: achar qualquer sessão, buscar tudo o que já foi dito, rodar qualquer comando.
- Fixar, adiar, silenciar, arquivar (com desfazer).
- No celular: a mesma visão de "esperando por você", ditado, abre no que terminou enquanto você estava fora; caiu a conexão, recupera e
  reenvia o que não chegou.

## Ordem de construção

| Fase | Entrega |
|---|---|
| **MVP** | Compartilhar sessão (assistir/dirigir) por time e departamento, autoria por mensagem com identidade no contexto, @menção, "esperando por quem", consumo por pessoa, agentes e skills compartilhados no time, aba de artefatos, check-ins, segredos inseridos na saída |
| **v0.2** | Passar a posse, bifurcar, threads privadas, takeover do admin, /recap com fontes, vigiar eventos, entregáveis com comentários por trecho, pool de contas com failover, puxar sessão de volta para o local, Cmd+K e seções |
| **v1** | Quadro branco compartilhado, notas em prévias e páginas, voz para consultar sessões, ajuste de CPU/memória ao vivo, credenciais curtas com aprovação de colega, catálogo da Enterprise com fork e revisão |
