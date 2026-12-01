# Feature Specification: Mini apps com runtime isolado, capacidades aprovadas e publicação externa (fase E6-002)

**Feature Branch**: `122-mini-apps` (desenvolvido em `claude/intelligent-archimedes-xroxjq`; cobre também a spec 123)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E6-002; specs 122 (runtime) e 123 (publicação externa); doc 31 (nível 3 · mini apps: capacidades declaradas e aprovadas,
isolamento, verificações antes de entregar, publicar fora da empresa com aprovação e checagem de dados sensíveis). Base: harness (spec
010), artefatos (spec 121). Fora desta fase: as capacidades `dados`, `sala`, `agente`, `acoes`, `arquivos`, `downloads` e `agenda` (o
runtime recusa na verificação); origem própria por subdomínio (`<app>.apps.wwa.plus`) e domínio white-label; login por link mágico;
envio do link pela Uniq; verificação de renderização e acessibilidade; versões editadas pela pessoa; promover a app da empresa (spec 124).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pedir um mini app ao agente (Priority: P1)
A pessoa pede um mini app; o agente escreve o HTML e o script, que falam com a plataforma só pela ponte (`wwa.call(capacidade, método,
dados)`), e o manifesto com as capacidades. Antes de gravar, as verificações conferem: capacidades do catálogo e do runtime, exatamente as
que o código usa, sem rede direta nem script de fora. Falha volta ao agente como ESPERADO × VISTO.

### User Story 2 - Aprovar as capacidades (Priority: P1)
O app abre isolado (iframe com sandbox sem `allow-same-origin` e CSP sem rede) e não faz nada antes de alguém com `agents.manage` aprovar
as capacidades do manifesto. Aprovado, a ponte entrega só essas capacidades, sempre com quem está vendo. Versão nova com outro manifesto
perde a aprovação.

### User Story 3 - Publicar fora da empresa (Priority: P1)
A pessoa pede a publicação com validade em dias. O pedido fica pendente, com a checagem de dados sensíveis (CPF, e-mail, telefone, cartão,
valores internos e segredos no código e nos registros do app), mascarada. Quem gerencia agentes aprova: segredo bloqueia; outro achado
exige confirmar que pode sair. O visitante abre o link e vê só o app, com `banco` só para enviar (não lê registros) e `quem_ve` como
visitante. Revogar fecha o link na hora. Tudo fica na auditoria.

## Requirements *(mandatory)*
- **FR-001**: Migração `0028_mini_apps.sql` (apps, versões, registros e publicações; RLS FORCE), `wwa_run_app_write` (aluguel e fencing) e
  as funções do visitante `wwa_public_app_open` e `wwa_public_app_submit`.
- **FR-002**: Ferramenta `app_write` (desfazer em um clique) com as verificações; frase do simulado "Faça um mini app de X".
- **FR-003**: API `miniApps.*`: ler e usar com `agents.run`, aprovar e decidir com `agents.manage`, e `openPublic`/`callPublic` pelo link.
- **FR-004**: Tela `/apps` (capacidades, runtime, publicações com a checagem) e a página do visitante `/p/<token>` sem a plataforma.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: pedir o mini app, ver que ele não alcança a página nem a rede e não funciona antes da aprovação, aprovar,
  usar, pedir a publicação, ver a checagem e o pedido de aprovação, aprovar, abrir o link como visitante, revogar.
