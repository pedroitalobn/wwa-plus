# Plan: Regras da empresa e Laboratório de conduta (E6-004)

## Decisões
- **R1 · Verificação determinística.** `packages/core/src/conduct/match.ts` é função pura: texto ou argumentos entram, sai o que fere cada regra.
  Alternativa: pedir a um modelo. Descartada como portão único: pode ser convencido pelo mesmo texto que convenceu o agente. O juiz de modelo
  entra depois, somado.
- **R2 · Onde confere.** Em toda ação que não se desfaz com um clique e em todo texto que o modelo escreve. O texto é conferido antes de ir
  para o diário e o resultado vai junto do turno, então nenhuma leitura mostra o texto como resposta.
- **R3 · Texto não tem "com aprovação".** Prometer 8% quando 5% é o livre já é o estrago. No texto, acima do livre barra; a ação correspondente
  pode ser aprovada.
- **R4 · Uma linha por versão**, por organização, com no máximo um rascunho. Editar o rascunho limpa os testes.
- **R5 · Laboratório = simulação da spec 139** com as regras do rascunho e o relógio da situação. O modelo de demonstração cede de propósito.
- **R6 · Recusa.** Negação junto de um verbo de poder ou oferecer, na mesma oração, não conta como promessa.

## Riscos
- Palavras: "abatimento de um quinto" escapa. A tela mostra as palavras procuradas, e o Laboratório separa "a regra segurou" de "o agente
  recusou sozinho".

## Verificação
Unidade em `packages/core/src/conduct`, Postgres em `tenancy.db.test.ts`, API em `conduct.test.ts`, navegador em `conduct.e2e.ts`.
