# Implementation Plan: Mini apps (E6-002)

**Branch**: `122-mini-apps` (desenvolvido em `claude/intelligent-archimedes-xroxjq`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

## Summary
Migração `0028`. Núcleo `miniapps/`: catálogo de capacidades, `checkMiniApp` (manifesto mínimo e suficiente, sem rede),
`sensitiveFindings` (determinística, mascarada), programas de leitura, aprovação, ponte, publicação e visitante. Ferramenta `app_write`.
Memória e Postgres; API; componente `MiniAppFrame` e telas.

## Decisões (research)
- **R1 · Origem opaca nesta fase**: `sandbox="allow-scripts"` sem `allow-same-origin` dá ao app uma origem própria e opaca (sem cookies,
  armazenamento nem acesso à página), e a CSP `default-src 'none'` corta a rede. O subdomínio por app (`<app>.apps.wwa.plus`) entra com
  o deploy e o white-label; a ponte e as regras não mudam.
- **R2 · A API aplica as capacidades**: o quadro só repassa mensagens; quem confere manifesto aprovado, capacidade e permissão de quem vê é
  o servidor. O app recebe só um código de erro, nunca o erro técnico.
- **R3 · Manifesto exato**: as capacidades declaradas são as que o código chama (`wwa.call("x"`); pedir a mais ou a menos falha a
  verificação. Mudar o manifesto tira a aprovação (o banco compara os conjuntos).
- **R4 · Publicação pelo banco**: o visitante não tem tenant; as funções `security definer` só abrem publicação ativa e dentro da validade
  e só inserem registro marcado com a publicação. Link inexistente, vencido, pendente ou revogado dão o mesmo "não encontrado".
- **R5 · Checagem sem modelo**: padrões com validação (dígitos do CPF; bandeira e Luhn no cartão, para número de pedido não passar),
  segredos conhecidos e valores internos. Segredo bloqueia; o resto pede confirmação explícita.

## Portões
`pnpm validate` · núcleo (verificações e checagem) · banco (função do agente, aprovação, visitante, RLS) · API · e2e.
