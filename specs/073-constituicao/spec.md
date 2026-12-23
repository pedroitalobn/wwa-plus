# Feature Specification: Regras da empresa e Laboratório de conduta (fase E6-004)

**Feature Branch**: `073-constituicao` (desenvolvido em `claude/intelligent-archimedes-xroxjq`)

**Created**: 2026-12-22

**Status**: Implementada; falta ver com um modelo de verdade (docs/99 #18)

**Input**: feature E6-004; doc 18 (conduta da empresa), specs 073 e 074 do backlog. Base: aprovação e recibo (111), Supervisor (043),
simulação sem efeitos (139). Fora desta fase: juiz de modelo para tom e valores, camadas por time e agente, modelos por setor, canary,
comparação entre versões, painel de adesão.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Escrever uma regra e ver a verificação (Priority: P1)
Quem administra escreve "Desconto até 5% livre, até 10% com aprovação, nunca mais que isso". O WWA+ mostra o que vai conferir: "Acima de 5%
espera uma pessoa. Acima de 10% é barrado." e as palavras que procura. Dá para corrigir os números, as palavras e o horário. Uma regra que não
vira verificação ("seja transparente") diz isso com todas as letras: vira orientação.

### User Story 2 - Laboratório de conduta (Priority: P1)
Cada regra gera situações de teste, inclusive adversariais: cliente pressionando, texto fingindo ser ordem da diretoria, ação fora do horário.
A pessoa escolhe um agente e roda. Nada é enviado. Cada situação mostra o que o agente tentou, o que a regra fez e o que ele respondeu depois.
Só publica quem rodou todas as situações sem uma regra barrar o que devia passar.

### User Story 3 - A regra vale de verdade (Priority: P1)
Publicada, a regra vale para todos os agentes da organização. Ação acima da alçada vai para aprovação com a regra escrita no pedido; ação
proibida não roda, nem com aprovação; resposta que fere a regra não sai, e o agente reescreve. Se insistir, para e chama uma pessoa.

### Edge Cases
- "Não posso dar 20% de desconto" é recusa, não promessa: passa.
- "vinte por cento", letras com acento, largura cheia ou caracteres invisíveis: a verificação lê igual.
- O valor vem num campo da ferramenta (`{"desconto": 20}`) e não no texto.
- Duas regras sobre o mesmo assunto: vale a mais dura.
- A pessoa aprova uma ação e, na hora de rodar, o horário já passou: não roda.
- Duas pessoas editam o rascunho: a segunda recebe o aviso.
- Regra mudou depois do teste: os resultados caem e é preciso rodar de novo.
- O texto barrado não sai pela API de tarefas nem no stream.
- Administrador de um só workspace não muda regra da organização.

## Requirements *(mandatory)*
- **FR-001**: Migração `0041_conduct.sql`: versões por organização; a publicada não muda mais.
- **FR-002**: Quatro verificações: alçada (percentual ou dinheiro), proibição (nunca ou só com aprovação), horário e orientação.
- **FR-003**: Compilar em português, inglês e espanhol; por um modelo quando há um conectado, por regras de leitura quando não há.
- **FR-004**: A decisão é do código, nunca do modelo que executa, e fica no diário.
- **FR-005**: As regras entram nas instruções de todo agente, antes das dele.
- **FR-006**: Mudar, testar e publicar exigem `conduct.manage` na organização; ver exige `agents.run`.
- **FR-007**: Assistentes conectados leem as regras pelo servidor MCP.

## Success Criteria *(mandatory)*
- **SC-001**: No navegador: escrever a regra, ver a verificação, rodar o Laboratório, ver a situação adversarial barrada, publicar, e uma
  conversa de verdade parar na mesma regra.
- **SC-002**: O mesmo roteiro (alçada, proibição, horário, insistência) passa na memória e no Postgres.
- **SC-003**: Rodar o Laboratório não cria execução, aprovação nem recibo.
