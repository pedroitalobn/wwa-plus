# WWA+

**Agentes de IA plug-and-play para empresas.** Um SaaS da [wwa.today](https://wwa.today) que transforma
o setup de agentes (modelo, conhecimento, canais, integrações, governança e infraestrutura) em algo
que uma empresa liga em minutos, com **fluxos prontos por área de negócio**.

> Pense num "OpenClaw empresarial": a mesma ideia de um agente que vive nos canais que você já usa e
> ganha skills, só que multiusuário, governado, auditável, com packs prontos e rodando na nuvem,
> no servidor da empresa ou no desktop.

## Onde roda

| Superfície | Para quem | Tecnologia |
|---|---|---|
| Web (`app.wwa.plus`) | Gestores, operadores, builders | React + Vite (SPA) |
| Desktop (macOS / Windows / Linux) | Workspace local-first de colegas de IA: Claude Code, Codex e agentes ACP | Electron + host local (SQLite) |
| Mobile (iOS / Android) | Controle remoto dos agentes: roster, conversa, aprovações, filas, parar agente, push | Expo (React Native) |
| CLI (`wwa`) | Devs e times de implantação | TypeScript compilado em binário único |
| Código (SDK + "agents as code") | Devs, GitOps, parceiros | `@wwa/sdk` (TS), SDK Python gerado via OpenAPI |
| Self-hosted | Enterprise / dados sensíveis | Docker Compose e Helm |

## Documentos de desenho

1. [Visão de produto](docs/01-visao-produto.md): problema, público, proposta e posicionamento
2. [Benchmark de mercado](docs/02-benchmark.md): concorrentes, lacunas e diferenciais
3. [Features e roadmap](docs/03-features.md): MVP, v0.2, v1 e catálogo de fluxos prontos
4. [Arquitetura](docs/04-arquitetura.md): stack, monorepo, runtime de agentes, multi-tenant e decisões (ADRs)
5. [Referências open source](docs/05-referencias-open-source.md): **OpenBot** (referência de produto, licença não comercial: só ideias), **t3code** (MIT, base técnica de orquestração), **Orca** (MIT, modelo multiagente), **Agent of Empires** (MIT, plugins e contrato de drivers), **Hermes Agent** (MIT), **HarnessRouter** (Apache-2.0, protocolo UHP), **The Agency** e **wshobson/agents** (MIT, especialistas e plugins), Rakazo, Open Dot, OpenMausBot, Codync, OpenClaw e OpenManus
6. [Fundação da plataforma](docs/06-fundacao-plataforma.md): obrigatório no dia 1 (multi-tenant, funções e roles, créditos, API/sandbox, backoffice, white-label, agnóstico de LLM)
7. [Camada de Contexto da Empresa](docs/07-contexto-empresarial.md): **o diferencial**, conexão com ERPs e bancos com o mínimo de fricção
8. [WWA+ Desktop](docs/08-workspace-desktop.md): workspace local-first de colegas de IA (Claude Code, Codex, agentes ACP, filas, arquivos, navegador, mensagens entre agentes)
9. [Orquestração, harness e controle remoto](docs/09-orquestracao-e-controle-remoto.md): t3code como base técnica, harnesses, relay, mobile para controlar agentes remotamente
10. [WWA+ Harness](docs/10-harness-wwa.md): **o segundo diferencial**, harness autogerenciável com aprendizado efetivo (base Hermes)
11. [Instalação plug and play e fricção mínima](docs/11-instalacao-e-friccao.md): fluxos de instalação por superfície, orçamentos de fricção e como garantimos com testes que bloqueiam release
12. [Qualquer harness, em qualquer lugar](docs/12-harness-local-credencial.md): WWA+ ou terceiros, desktop ou WWA+ Cloud, créditos, chave de API ou assinatura própria
13. [Hub de conexões](docs/13-conexoes-canais.md): WhatsApp (oficial e não oficial via whatsmeow), redes sociais e sites
14. [Global desde o nascimento](docs/14-global-idiomas-paises-moedas.md): pt-BR, inglês e espanhol; Brasil, EUA e Europa; multimoeda
15. [Uniq.chat no fluxo](docs/15-uniq-no-fluxo.md): Uniq como **provedor de canais integrado, nunca fundido**, e seus docs como referência para replicar features
16. [Conta Uniq conectada](docs/16-conta-uniq-conectada.md): canais, contexto, ações, gatilhos, sinais de aprendizado, ROI e Packs que a conexão destrava
17. [Contexto compartilhado entre provedores](docs/17-contexto-compartilhado-entre-provedores.md): uma fonte única de instruções, skills e memória para todos os agentes, e roteamento por papel
18. [Harness personalizável](docs/18-harness-personalizavel.md): **terceiro diferencial**, a constituição da empresa dentro dos agentes, com Laboratório de conduta
19. [Multiplayer e compartilhamento](docs/19-multiplayer-e-compartilhamento.md): **quarto diferencial**, o time compartilha sessões, agentes, skills e entregáveis (modelo Polaris)
20. [Plataforma de agentes 2027](docs/20-plataforma-2027.md): agentes como atores, filesystem com RBAC, conversa separada da sessão, listeners, workflows como código e apps forkáveis
21. [Glossário](docs/21-glossario.md): termos canônicos do WWA+ para pessoas e agentes de código
22. [Configuração dos modelos](docs/22-configuracao-dos-modelos.md): esforço, interruptores do provedor, constituição base e contrato de conclusão ("modo deus" legítimo)
23. [Galeria](docs/23-galeria-skills-e-agentes.md): skills e agentes prontos para replicar (conteúdo, vídeos curtos, social media, prospecção, leads, vendas)
24. [Cérebro da Empresa como wiki viva](docs/24-cerebro-wiki-viva.md): conhecimento em markdown mantido por agentes, com recibos, e um segundo cérebro para cada pessoa
25. [Mapa Vivo](docs/25-grafos-faceis-e-ludicos.md): engenharia de grafos fácil e lúdica (jardim, revisão em cartas, missões, simulação)
26. [Time base de agentes](docs/26-time-base-de-agentes.md): os agentes que nascem com o WWA+ (18 áreas + Assistente pessoal, Tarefas em massa e Comunicações)
27. [Engenharia de contexto](docs/27-engenharia-de-contexto.md): como nós dois construímos o WWA+ entre sessões (três camadas, exemplos, portões) e como isso vale para os agentes dos clientes
28. [Harness, loop e grafo](docs/28-harness-loop-grafo.md): as três camadas que decidem se um agente funciona, "concluído quando", evidência, portões pelo preço de desfazer e lições na camada dona
29. [Servidor MCP do WWA+](docs/29-servidor-mcp.md): controlar agentes e a plataforma de qualquer cliente MCP desde o v0, com escrita governada
30. [Interface e design](docs/30-interface-e-design.md): design system WWA, agentes animados como mascotes, 21st.dev e componentes de IA, e a stack do front
31. [Artefatos e mini apps](docs/31-artefatos-e-mini-apps.md): **sexto diferencial**, agentes entregam documentos, apresentações, planilhas, painéis e mini apps com dados ao vivo e capacidades aprovadas
32. [Time ao vivo](docs/32-time-ao-vivo.md): ver os agentes ativos e como se relacionam (Órbita, Escritório isométrico, Lista, modo TV e replay), só com eventos reais
33. [Integrações e conectores MCP](docs/33-integracoes-e-mcp.md): Gateway MCP, conectores nativos, Composio e Pipedream, MCP remoto com OAuth plug and play, MCP local e catálogo
34. [Agentes como membros](docs/34-agentes-como-membros.md): agentes no mesmo diretório, times e departamentos das pessoas, com função, responsável humano e a visão "Feito para mim"
35. [Ilha do desktop e fila de atenção](docs/35-ilha-e-fila-de-atencao.md): pílula no alto da tela (notch do MacBook) para aprovar, responder e acompanhar os agentes sem abrir o app, com a mesma fila no celular e na web
36. [Criação fluida](docs/36-criacao-fluida.md): agentes e workflows nascem de uma frase, com cartão de prévia, até 3 perguntas, teste e publicação; nada de terminal no caminho padrão
37. [Ajustes e telas de gestão](docs/37-ajustes-e-telas-de-gestao.md): estrutura de Ajustes por hierarquia, agenda, uso de modelos, biblioteca de arquivos, cofre ampliado, importar e exportar
38. [Buscar, adicionar e o Batedor](docs/38-buscar-adicionar-e-batedor.md): busca única de agentes e skills, adicionar skill em segundos e o agente que garimpa o mercado
39. [OpenBot mapeado](docs/39-openbot-mapeado.md): arquitetura do OpenBot em sala limpa, como replicar cada módulo no WWA+ e a cobertura de tudo o que ele já lançou
40. [Voz e motor de fala](docs/40-voz-e-motor-de-fala.md): Whisper próprio para áudios de WhatsApp, ditado e respostas em áudio, com opção de usar a conta conectada ao agente ou o próprio computador
41. [Raspagem, navegação e proxies](docs/41-raspagem-navegacao-e-proxies.md): Crawl4AI num worker próprio para ler páginas como Markdown, perfis de proxy por workspace com credenciais no cofre, regras de uso e CloakBrowser opcional
42. [Hosts compartilhados, VPS e Auditoria e Uso](docs/42-hosts-compartilhados-vps-e-auditoria.md): agentes rodando no computador ou servidor da empresa, compartilhados com times e departamentos por túnel só de saída, VPS plug and play e o módulo de auditoria e consumo
43. [Admin, usuários e infra da Uniq mapeados](docs/43-uniq-admin-usuarios-e-infra-mapeados.md): backoffice, gestão de usuários e infraestrutura da Uniq comparados com o WWA+, com o que replicar, adaptar ou deixar de fora e as specs 160 a 169
44. [Lacunas frente a Orca, OpenBot e agentes.chat](docs/44-lacunas-orca-openbot-agentes-chat.md): o que os três têm e o WWA+ ainda não, feature a feature, conferido no código, com ordem sugerida de construção
45. [OpenBot por área](docs/45-mapa-openbot-por-area.md): o que ele tem em cada área, a que distância o WWA+ está, se o nosso é fácil de usar e a nova ordem de construção

**Resumo do plano:** [docs/00-plano-resumido.md](docs/00-plano-resumido.md)

**Perguntas pendentes:** [docs/99-perguntas-pendentes.md](docs/99-perguntas-pendentes.md) (todas reunidas para o final)

## Como construímos

Spec-Driven Development com [GitHub Spec Kit](https://github.github.com/spec-kit/):
[constitution](.specify/memory/constitution.md) → [backlog de specs](specs/README.md) → `spec.md` → `plan.md` → `tasks.md` → código.

## Status

Fase de desenho (nov/2026). Próximo passo: scaffold do monorepo e primeiro fluxo ponta a ponta
(agente de atendimento no WhatsApp com base de conhecimento).
