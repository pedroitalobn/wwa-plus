# Constitution do WWA+

Princípios que toda spec, plano, tarefa e linha de código do WWA+ devem respeitar.
Uma spec ou PR que viole um artigo precisa justificar a exceção explicitamente no `plan.md`.

**Versão:** 0.8.0 · **Ratificada em:** 2026-11-28 · **Última alteração:** 2026-11-28

---

## I. Pronto antes de configurável (plug and play)
Toda capacidade nasce com um padrão que funciona sem configuração. Configuração avançada aparece
de forma progressiva, só quando é relevante. Uma feature que exige setup técnico para entregar o
primeiro valor não está pronta.
- Ninguém precisa de chave de API, configuração técnica ou TI para chegar ao primeiro valor, salvo exigência de segurança da própria empresa.
- Toda spec declara um **orçamento de fricção** (passos, campos, decisões, tempo, ações fora do produto) e o caminho zero-configuração.
- Detectar antes de perguntar; erro sempre com solução no idioma do usuário.
- Os **caminhos de ouro** de instalação e onboarding rodam em máquinas limpas no CI; release com caminho de ouro falhando ou fora do orçamento é bloqueada.
  Ver [docs/11](../../docs/11-instalacao-e-friccao.md).

## II. Um produto, todas as superfícies
Web, desktop, mobile, CLI e SDK expõem os mesmos agentes e o mesmo estado através de **contratos
compartilhados** (`packages/contracts`). Comportamento, orquestração e lógica reutilizável vivem em
pacotes; código específico de plataforma fica restrito a navegação, armazenamento, permissões e
interações nativas. Um fluxo central cobre toda superfície aplicável ou degrada com um motivo explícito.

## III. Frontend expressa intenção; backend é dono da verdade
O frontend envia intenção e renderiza estado. Orquestração, autorização, validação, retries,
recuperação e tradução de provedores pertencem ao backend.

## IV. Agnóstico de fornecedor, atrás de adaptadores
Modelos, canais, sandboxes, integrações, billing, armazenamento e voz ficam atrás de interfaces
neutras. Código, SDK e configuração de fornecedor vivem **apenas** em
`packages/adapters/src/providers/<família>/<id>/`. Nomes de fornecedor não aparecem em contratos,
colunas de banco, rotas ou UI. Nenhum fornecedor hospedado é obrigatório para o núcleo rodar em self-host.
**Produtos externos, inclusive a Uniq.chat, são integrados e nunca fundidos**: só por API pública, webhooks e MCP, sem código, banco,
repositório ou deploy compartilhados. Features inspiradas neles são reimplementadas no WWA+.

## V. Multi-tenant seguro por padrão (NÃO NEGOCIÁVEL)
- Hierarquia única: Parceiro → Enterprise → Organização → Workspace → ambiente (`live`/`test`).
- Todo dado de negócio pertence a uma organização e a um workspace; filtragem na aplicação **e** Postgres RLS com `FORCE`.
- Toda autorização passa por `authz.can()` (Usuário → Funções → Roles → Permissões, com escopo); nenhuma checagem ad hoc.
- Toda assinatura tem um usuário titular; todo consumo é lançado no ledger de créditos.
- Credenciais de clientes com envelope encryption; o modelo **nunca** vê segredos em texto puro.
- Código de terceiros e de usuários roda em sandbox, sem acesso à rede interna.
- Toda ação que altera dados é auditada (quem, o quê, quando, por meio de qual agente).

## VI. Humano no comando
Ações sensíveis passam por regras de aprovação declaradas pelo cliente. Um pedido de aprovação
nunca bloqueia a conversa nem trabalho não relacionado. Delegação a sub-agentes não concede
autoridade extra nem contorna aprovações. Handoff para humano está sempre disponível.

## VII. Execuções duráveis e idempotentes
Toda execução de agente ou fluxo é persistida, retomável após falha ou deploy e executa uma única
vez (lease + fencing). Eventos externos (webhooks de canais, pagamentos) são deduplicados por chave
de idempotência.

## VIII. Spec antes de código; teste antes de merge; etapa a etapa
O WWA+ é construído em **etapas pequenas**: cada uma termina utilizável, testada, revisada e documentada, com padrão de código de empresa
de grande porte (segurança, observabilidade, testes e revisão em todo PR). Nenhuma etapa começa com a anterior pela metade.
Toda feature começa em `specs/NNN-nome/spec.md` (o quê e por quê), depois `plan.md` (como) e
`tasks.md`. Contratos têm testes; adaptadores têm testes de conformidade offline e determinísticos;
agentes e packs têm evals que rodam antes de publicar.

## IX. Observável e mensurável
Toda execução tem trace (OpenTelemetry) com custo, latência e resultado. Todo agente expõe métricas
de valor de negócio (resolução, horas economizadas, receita influenciada) e custo.

## X. Global desde o nascimento: multilíngue, multipaís e multimoeda
- Interface, agentes, Packs, e-mails e documentação em **pt-BR, inglês e espanhol** desde o primeiro dia; nenhum texto visível fora dos catálogos.
- Organizações têm país (Brasil, EUA, Europa no início); identificadores fiscais, impostos, privacidade (LGPD, GDPR, CCPA) e meios de
  pagamento ficam em adaptadores por país, nunca em campos ou condicionais fixos de um país.
- Todo valor monetário tem moeda (ISO 4217) e todo horário tem fuso; datas, números, telefones e endereços seguem o locale.
- Região de dados escolhida por organização. Ver [docs/14](../../docs/14-global-idiomas-paises-moedas.md).

## XI. Contexto da empresa com menor fricção e menor privilégio
Conectar dados da empresa usa sempre o degrau de menor fricção disponível (arquivo → OAuth → Connector → usuário somente leitura → MCP → navegador).
O Connector só abre conexões de saída; credenciais de bancos on-prem não saem da rede do cliente. Agentes consultam dados pelo modelo
semântico, com mascaramento e filtro por linha; **escrita nunca é feita direto no banco**, só pela API do sistema e sob políticas de ação.

## XII. Agnóstico de modelo, de agente e de local
O usuário escolhe de forma independente o **harness** (WWA+ ou de terceiros), o **local** (desktop, servidor próprio ou WWA+ Cloud) e a
**credencial** (créditos WWA+, chave de API própria ou login na própria assinatura), de qualquer cliente. Assinaturas são usadas só pelo
fluxo oficial do provedor, para uso individual, sem que a WWA+ leia ou intermedeie credenciais, e respeitando a matriz de termos.
Nenhuma feature depende de um modelo, provedor, gateway ou runtime de agente específico. O runtime escolhe por capacidade declarada
no catálogo; qualquer endpoint compatível com OpenAI/Anthropic, gateways, modelos self-hosted e agentes via ACP são suportados por adaptadores.

## XIII. Aprendizado verificado, com escopo e reversível
Todo aprendizado do harness (memória, skill, regra, exemplo, roteamento) tem origem rastreável, escopo explícito (contato, agente, time,
organização, Enterprise) e passa pelo ciclo propor → verificar → aprovar → medir. Só permanece o que melhora uma métrica definida; o resto é
revertido automaticamente. Aprendizado **nunca amplia permissões, orçamento ou autonomia** além da política, fontes não confiáveis só geram
candidatos para revisão humana, e todo item aprendido pode ser inspecionado, editado e revertido no ledger.

## XIV. Simplicidade com motivo
Complexidade só é aceitável quando protege uma fronteira real (segurança, tenant, durabilidade) ou
torna a experiência do usuário mais simples e confiável. Cada texto na tela é UI: comece removendo.

---

## Governança
- Alterações nesta constitution exigem PR próprio, com motivo e impacto nas specs existentes.
- Versionamento semântico: MAJOR remove/redefine um artigo; MINOR adiciona; PATCH esclarece.
- O comando de análise (`/speckit.analyze`) e a revisão de PR verificam aderência a estes artigos.
