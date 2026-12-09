# 43 · Admin, gestão de usuários e infra da Uniq mapeados

A Uniq já roda em produção há bastante tempo e resolveu problemas que o WWA+ vai encontrar: operar centenas de clientes pelo backoffice,
convidar e bloquear gente, apagar sem perder dado, voltar de um desastre. Este documento mapeia o que ela faz nessas três áreas e diz, item
por item, o que vale trazer para o WWA+.

**Regra de sala limpa (AGENTS.md, doc 05):** o mapa descreve **comportamento**, nunca código. Nada da base da Uniq é copiado nem fundido; a
Uniq continua integrada só por API, webhooks e MCP. Onde o WWA+ já tem uma escolha melhor, ela fica.

**Legenda.** Estado no WWA+: **tem** (feito e verificado), **parcial** (existe uma parte ou só no plano), **não tem**. Recomendação:
**replicar** (mesmo comportamento), **adaptar** (a ideia, com o desenho do WWA+), **já temos**, **não vale** (não serve ao produto).
A coluna "Spec" aponta a spec existente que absorve o item ou uma das novas propostas na seção 5.

## 1 · Onde o WWA+ já está à frente

Antes da lista do que falta, o que **não** se deve trocar pelo jeito da Uniq:

| WWA+ | Uniq | Por que manter |
|---|---|---|
| Isolamento por **RLS `FORCE`** no Postgres, papel `wwa_app` sem bypass (spec 002) | Filtro por workspace na aplicação | Um `where` esquecido não vaza dado de outro cliente |
| Impersonação com **motivo, prazo e aviso ao cliente** (spec 008) | Impersonação delegada sem consentimento nem aviso | Confiança: o cliente sabe quando o suporte entrou |
| **Passkeys** e 2FA obrigatório para o staff em produção (spec 003) | TOTP para usuários, sem passkey | Phishing de conta de staff é o pior incidente possível |
| **Lista de sessões** com "encerrar as outras" na tela de Segurança | Sem lista de sessões | Pessoa vê onde está logada |
| **Recibos assinados** (ed25519) das ações dos agentes | Auditoria só no banco | Prova que vale fora do sistema |
| Rotas, API e CLI em inglês desde o começo (ADR 101) | Rotas em português | Produto multi-país |

## 2 · Admin da plataforma (backoffice)

O backoffice do WWA+ hoje tem `me`, lista de organizações, impersonação e auditoria. A Uniq tem 131 capacidades no admin. O que conta:

| Capacidade na Uniq | WWA+ hoje | Recomendação | Spec |
|---|---|---|---|
| **Funções de staff** com concessões que **expiram** e **revisão a cada 90 dias** (quem não é revisto perde o acesso) | parcial: `staff_members` com papéis fixos, super admin pelo env | **Replicar** concessão com validade, motivo e revisão periódica | 008 |
| **Carteira**: staff de conta ou de parceiro só vê os clientes da sua carteira | não tem | **Adaptar** ao nível Parceiro → Enterprise da tenancy (spec 002) | 008 · 009 |
| **Bloquear organização ou usuário em cascata**: bloquear derruba sessões, pausa agentes, rotinas, canais e webhooks; desbloquear devolve tudo | não tem | **Replicar**. Com agentes autônomos, bloquear sem parar o que roda sozinho não bloqueia | 160 |
| **Ações comerciais no cliente**: trocar plano, estender teste, dar créditos, liberar módulo, sempre com motivo | não tem (backoffice só lista) | **Replicar**, cada ação com motivo obrigatório, auditoria e aviso no app do cliente | 008 · 005 |
| **Recursos beta por cliente** (liga um módulo em teste só para algumas organizações) | não tem | **Adaptar** dentro do controle de recursos da seção 4 | 162 |
| **Suporte responsável** por cliente (quem atende, histórico de atendimentos) | não tem | **Adaptar**, leve: dono da conta no staff e notas internas | 008 |
| **Parceiros, comissões e repasses** | parcial: o nível Parceiro existe na tenancy | **Adaptar** na v1, junto com o white-label | 009 |
| **Provedores pelo admin** (chaves, pools, prioridade, saúde) sem novo deploy | parcial: tudo por variável de ambiente | **Replicar**: catálogo de provedores e modelos com chave cifrada no banco e teste de conexão | 006 · 008 |
| **Planos, preços, cupons, cobrança de inadimplentes e reembolsos** | parcial: Stripe simulado | **Adaptar**: cupons, régua de cobrança e reembolso ficam no Stripe; o backoffice mostra e dispara | 005 |
| **Comunicados** (faixa ou modal no app, por público, com período e idioma) | não tem | **Replicar** | 161 |
| **Central de Sucesso** (saúde de cada cliente: uso, último acesso, risco de cancelar) | parcial: auditoria | **Replicar** em cima do módulo Auditoria e Uso | 159 |
| **Parada de emergência** global, por organização e por canal | não tem | **Replicar**. É o botão que o time precisa ter no dia em que um agente sai do controle | 163 |
| **Fila de pedidos de LGPD** (exportação e exclusão com prazo) | não tem | **Replicar** | 061 |
| **Fila de pedidos do cliente** (cancelamento, nota fiscal, troca de titular) | não tem | **Adaptar** na v0.2, quando a cobrança real existir | 005 |

**O que falta na própria Uniq e vale fazer desde já no WWA+:** consentimento do cliente para impersonação (o aviso já existe; falta a
opção "exigir aprovação"), **modo de manutenção** com mensagem no app, **página de status** pública (spec 153), **lista de IPs permitidos**
para o backoffice e **revogar a sessão de alguém do staff** na hora.

## 3 · Gestão de usuários e acesso

| Capacidade na Uniq | WWA+ hoje | Recomendação | Spec |
|---|---|---|---|
| Entrar com **e-mail e senha** | tem | já temos | 003 |
| Entrar com **nome de usuário e senha** | não tem | **Replicar**: nome de usuário único, gerado no cadastro e editável | 164 |
| Entrar com **celular e código** | não tem | **Replicar**. O canal do código (WhatsApp pela Uniq ou SMS) está em aberto no doc 99 | 164 |
| **Link mágico** por e-mail | não tem (só o link de verificação) | **Replicar** | 164 |
| **Esqueci a senha** | não tem | **Replicar**, e trocar a senha **encerra as outras sessões** (a Uniq não faz isso; é uma falha dela) | 164 |
| Google e Apple | parcial: Google e Microsoft configuráveis | **Adaptar**: Apple quando sair o app iOS | 003 |
| Verificação em duas etapas (TOTP) | tem, com passkeys a mais | já temos | 003 |
| **Convites** individuais, com reenvio, revogação e validade | não tem (só `dev.addMember` em desenvolvimento) | **Replicar**. Sem convite a empresa não cresce dentro do produto | 165 |
| **Convite em lote** colando uma lista solta, que a IA organiza em nome, e-mail e papel | não tem | **Adaptar**: prévia editável antes de enviar, nunca envio direto | 165 |
| 5 papéis padrão e **papéis personalizados** | parcial: 5 papéis de sistema e 15 permissões, sem personalizados | **Replicar** papéis personalizados. O catálogo de permissões cresce com os módulos do WWA+, não se copia a lista de 169 da Uniq | 004 |
| Herança por **time e departamento** | parcial: planejado | já planejado | 133 |
| Filas de atendimento e distribuição | não tem | **Não vale** aqui: é do domínio da Uniq. O WWA+ tem a fila de atenção dos agentes (doc 35) | — |
| **Presença** (online, ausente) e **modo invisível** com permissão | não tem | **Adaptar**: presença das pessoas entra no Time ao vivo (doc 32); invisível depois, com a mesma regra de "só sinal passivo" | 133 |
| Chaves de API com escopo | tem (tela Desenvolvedores) | já temos | 007 |
| Servidor MCP com OAuth para clientes externos | parcial: planejado | já planejado | 116 |
| **Exportar meus dados** e **excluir minha conta** | não tem | **Replicar** junto com a fila de LGPD do backoffice | 061 |
| Desativar a própria conta (sem apagar) | não tem | **Replicar** junto | 061 |
| SSO corporativo (SAML, SCIM) | não tem (nem a Uniq) | já planejado para a v1 | 052 |

## 4 · Infra e backend

| Capacidade na Uniq | WWA+ hoje | Recomendação | Spec |
|---|---|---|---|
| Monólito com serviços auxiliares em Python | tem: API e worker em TypeScript, worker Python de raspagem | já temos o equivalente | 001 |
| Fila por canal (RabbitMQ) | tem: NATS | já temos | 001 |
| Redis para cache, limite de requisições e presença | não tem; o limite de tentativas de login fica **na memória** do processo | **Adaptar**: mover o limite para o Postgres antes de rodar mais de uma réplica da API; NATS KV para presença; Redis só se medirmos necessidade | 160 |
| Busca vetorial (pgvector) | não tem | **Adaptar** quando a memória dos agentes precisar de busca semântica | 044 |
| **Exclusão lógica em toda tabela**, gatilho que guarda qualquer exclusão física num arquivo de registros apagados e teste no CI que reprova `DELETE` em tabela com exclusão lógica | parcial: `deleted_at` em 6 de 29 migrações | **Replicar**: padrão no molde de tabela, gatilho de arquivo, verificação no harness (`check:soft-delete`) | 166 |
| **Lixeira** com restauração pelo usuário | não tem | **Replicar** junto | 166 |
| **Backup contínuo e restauração a um ponto no tempo**, com teste de restauração | não tem: o deploy no Dokploy não tem backup | **Replicar** já. É o maior risco do deploy atual | 167 |
| Monitor externo de saúde e página de status | não tem | **Replicar** | 153 |
| Publicação sem parada | parcial: o compose recria os containers | **Adaptar**: healthcheck, troca gradual e migrações compatíveis com a versão anterior (expandir, depois contrair) | 153 |
| Plano de eventos interno | parcial: NATS e eventos de domínio | já temos a base | 001 |
| Webhooks com retentativa e reenvio manual | tem: tentativas e próxima tentativa por entrega | já temos; falta o botão de reenviar na tela | 007 |
| Parada de emergência | não tem | **Replicar** | 163 |
| Pools de provedores (proxies, números) | parcial: perfis de proxy planejados | já planejado | 156 |
| Gateway de modelos com fallback e custo por chamada | parcial: um provedor; gateway planejado | já planejado | 006 |
| **Auditoria automática**: toda escrita na API vira registro, sem depender de cada rota lembrar | parcial: auditoria gravada rota a rota | **Replicar** como middleware do oRPC sobre toda mutação | 168 |
| **Controle de recursos em 4 eixos** (plano, módulo ligado no workspace, recurso beta, permissão) numa decisão só | parcial: permissões e plano separados | **Replicar** como uma função única que as telas, a API e os agentes consultam | 162 |
| **Moeda, fuso, país e formatos do workspace** | parcial: só o país da organização | **Replicar**: moeda e fuso no workspace, tudo formatado por `Intl` a partir deles | 061 |
| Arquivos em armazenamento de objetos | não tem: arquivos dos agentes guardados como texto no Postgres (até 200 mil caracteres) | **Replicar**: S3 compatível (MinIO no compose), links assinados, limite por plano | 169 |
| Erro técnico nunca aparece na tela | parcial: erros traduzidos no i18n, sem filtro central | **Replicar**: filtro central na API e no SDK | 168 |

## 5 · Novas specs propostas e prioridade

Ordem sugerida, da mais urgente para a menos:

| Prioridade | # | Spec | Por quê agora |
|---|---|---|---|
| 1 | 167 | **Backup e restauração** (backup contínuo do Postgres para armazenamento de objetos, restauração a um ponto no tempo, teste mensal automático, runbook) | O WWA+ já está em produção sem backup |
| 2 | 164 | **Entrada por usuário, celular e link** (nome de usuário, celular com código, link mágico, esqueci a senha que encerra as outras sessões, `WWA_SUPER_ADMIN_USERNAME`) | Pedido do dono do produto; depende do canal do código (doc 99) |
| 3 | 165 | **Convites** (individual e em lote com prévia, reenvio, revogação, validade, papel e time no convite) | Sem isso só se entra numa organização criando outra |
| 4 | 163 | **Parada de emergência** (global, por organização, por agente e por canal; pausa execuções, rotinas, envios e webhooks; retomada com registro) | Agentes autônomos exigem um freio único |
| 5 | 160 | **Bloqueio em cascata** (organização e usuário, sessões derrubadas, agentes pausados, motivo, aviso; limites de tentativa fora da memória) | Base do backoffice e da cobrança |
| 6 | 166 | **Exclusão lógica e lixeira** (molde de tabela, gatilho de arquivo, verificação no harness, lixeira com restauração) | Fica mais caro a cada tabela nova |
| 7 | 168 | **Auditoria automática e erro seguro** (middleware de mutação, filtro central de erro técnico) | Fecha buracos de auditoria sem depender de disciplina |
| 8 | 162 | **Controle de recursos** (plano, módulo, beta e permissão numa decisão só) | Pré-requisito de planos reais e recursos beta |
| 9 | 161 | **Comunicados** (faixa e modal por público, período e idioma) | Barato e útil desde o primeiro cliente |
| 10 | 169 | **Armazenamento de objetos** (S3 compatível, links assinados, limites) | Arquivos maiores e mídia dos canais |

As ações comerciais, as concessões de staff com validade e a carteira entram na spec 008; papéis personalizados na 004; LGPD e locale do
workspace na 061; presença na 133.
