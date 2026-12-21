# Feature Specification: Criação de agente guiada pelo objetivo, com apps conectados no fluxo (fase E5-002)

**Feature Branch**: `138-criacao-guiada` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-21

**Status**: Draft

**Input**: feature E5-002; specs 127 (conjuntos por agente) e 138; docs 33 e 36. Pedido do dono do produto em 2026-12-21: a criação deve
começar pelo objetivo do agente, a conexão de apps tem de ser fácil e dentro do fluxo. Referências só como ideia (sala limpa): OpenBot e
agentes.chat (AGPL-3.0). Fora desta fase: a partir de documento, "me observe fazendo", Composio e Pipedream (E4-006).

## Contexto
Criar um agente hoje é preencher nome, instruções e modelo. Quem implanta agentes na empresa sabe o objetivo, não o prompt.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Do objetivo ao cartão (Priority: P1)
A pessoa escreve o que o agente precisa resolver. O WWA+ devolve um cartão com nome, área, o que ele vai fazer em três linhas, apps que
ajudam, autonomia, modelo recomendado com motivo e custo, e no máximo três perguntas que já vêm com a resposta sugerida.

### User Story 2 - Conectar apps ali mesmo (Priority: P1)
Cada app sugerido tem um botão Conectar que leva ao login do próprio app e volta para o rascunho. A pessoa escolhe quais conexões o agente
pode usar. O agente usa as ferramentas do app: leitura direto; o que não tem desfazer espera aprovação.

### User Story 3 - Testar e publicar (Priority: P1)
A pessoa manda uma mensagem de teste e lê a resposta, sem efeito nenhum fora da tela. Publica e cai na conversa com o agente, com três
primeiras tarefas para experimentar.

### Edge Cases
- Sem modelo conectado: o rascunho sai pelas regras; o teste diz que falta conectar um modelo, sem fingir resposta.
- Modelo devolve rascunho inválido: vale o rascunho pelas regras.
- Login do app abandonado: o rascunho continua guardado no navegador.
- Token do app vencido: renova sozinho; se não der, a ferramenta diz que a conexão precisa de novo login.

## Requirements *(mandatory)*
- **FR-001**: `agents.draft` sem estado; `agents.try` faz uma chamada sem ferramentas; `agents.create` recebe autonomia, tipo de trabalho e
  conexões. Todas com `agents.manage`.
- **FR-002**: Autonomia aplicada pelo harness, não só escrita na instrução: "só consulta" não recebe ferramenta com efeito; "sempre
  pergunta" exige aprovação em toda ferramenta com efeito; "faz o que dá para desfazer" segue o preço de desfazer.
- **FR-003**: Só conexões do workspace podem ser dadas a agentes; conexão pessoal continua da pessoa. Ferramenta em quarentena não vai
  para o agente.
- **FR-004**: Catálogo de apps com endereço MCP oficial. App que depende de conta nossa aparece como "em breve", sem botão que não funciona.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: do objetivo ao agente publicado em até 3 minutos e 5 cliques.
- **SC-002**: O agente chama uma ferramenta de um servidor MCP conectado; a que não tem desfazer espera aprovação.
