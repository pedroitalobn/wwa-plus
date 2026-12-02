# Feature Specification: Galeria como vitrine com experimentar, versões revisadas e replicar (fase E5-003)

**Feature Branch**: `137-galeria` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-01

**Status**: Draft

**Input**: feature E5-003; specs 094 (Galeria e replicar) e 137 (vitrine única); doc 23 (experimentar sem instalar com execuções
gravadas, cada versão um pacote fechado com impressão e revisão, recibo de instalação). Fora desta fase: abas Times, Skills, Apps,
Conexões, Workflows e Conduta (só Agentes agora), perguntas de setup ao replicar, atualizar com "manter a minha ou trocar", páginas
públicas e perfis de quem publica, filtros por setor e país.

## Contexto

A Galeria é a vitrine única de itens prontos. Nesta fase, a aba **Agentes**: procurar por área e por texto, **experimentar sem
instalar** vendo as execuções gravadas de cada versão (sem gastar tokens), e **replicar** uma versão **aprovada** no workspace, com um
**recibo de instalação** (quem, qual versão e impressão, em qual organização e workspace, com quais ferramentas e o preço de desfazer).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Procurar por área (Priority: P1)
A pessoa filtra pela área (Atendimento, Comercial, Finanças, RH…) e por texto e vê os cartões com a versão aprovada mais recente.

### User Story 2 - Experimentar sem instalar (Priority: P1)
No cartão, "Experimentar" mostra as execuções gravadas da versão: o pedido, os passos e a resposta. Nada é criado no workspace.

### User Story 3 - Replicar e ver o recibo (Priority: P1)
"Replicar" cria o agente no workspace a partir da versão aprovada e mostra o recibo; o agente aparece na tela "Agentes" e o recibo fica na
auditoria. Versão pendente ou recusada não se instala.

### Edge Cases
- Versão inexistente, não aprovada ou de outro item → `NOT_FOUND`/`CONFLICT`. Sem `agents.manage` → `FORBIDDEN` para replicar.

## Requirements *(mandatory)*
- **FR-001**: Catálogo da plataforma (`gallery_items`, `gallery_versions`), com textos nos três idiomas, impressão da versão (SHA-256 do
  pacote), estado de revisão e quem revisou, e as execuções gravadas.
- **FR-002**: Instalações (`gallery_installations`, molde de `notes`) com o recibo.
- **FR-003**: API `gallery.list` e `gallery.item` (`agents.run`), `gallery.install` (`agents.manage`); tela "Galeria".

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: filtrar por área, ver as execuções gravadas sem instalar nada, replicar e ver o recibo e o agente novo.
