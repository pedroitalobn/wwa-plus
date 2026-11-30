# Progresso da spec 004 · Funções, roles e permissões

## Feito (T001–T009)
- Core `packages/core/src/authz/`: catálogo fechado de 8 permissões, 7 roles de sistema, `effectivePermissions` e `authorize`
  (não membro → `NotFound`, membro sem a permissão → `Forbidden`), programas de gestão (roles, funções, atribuições, membros), tudo
  exigindo `access.manage` (membros: `members.read`) e auditado em `organization_audit_log`.
- Migração `0004_authz.sql`: `roles`, `job_functions`, `job_function_roles`, `function_assignments` no molde (RLS `FORCE`, membresia);
  papel `wwa_owner` sem `BYPASSRLS` dono das funções `SECURITY DEFINER`; políticas de leitura `to wwa_app` (membros se veem, de fora não).
- A política de 2FA passou de "só a dona" para a permissão `organization.security` (dona e Admin têm).
- API: `ROUTE_ACCESS` declara o que cada procedimento exige, com tipo que obriga toda rota nova a declarar; rotas de workspace passam por
  `resolveAuthorizedTenant`. Contrato `authz.me`, `authz.catalog`, `roles.*`, `functions.*`, `assignments.*`, `members.list`.
- Interface: tela `/acessos` (pessoas e atribuições, funções, papéis personalizados); navegação, abas e formulários só aparecem com a
  permissão (`usePermissions`, via `authz.me`). CLI: `wwa permissoes [--workspace <id>] [--json]`.

## Verificação
| E1-006 · passo | Resultado |
|---|---|
| Criar a função Supervisor com roles customizados | ✅ core (memória), Postgres real, API e e2e no navegador (papel "Ler auditoria" + Operador) |
| Atribuir e ver telas e rotas liberadas e bloqueadas | ✅ e2e: Caio no Atendimento vê a aba Auditoria e a API responde 200; no E-commerce a aba some e a API responde 403; sem a atribuição, 403 na requisição seguinte; Caio não vê Acessos |

Outros: o teste do roteador percorre o contrato e, para cada rota com permissão, confere `FORBIDDEN` para membro sem ela e `NOT_FOUND`
para não membro (com a autorização desligada, 11 testes falham); testes de banco cobrem nomes repetidos, role em uso, role de outra
organização, atribuição para quem não é membro e escrita direta no banco por outra organização (recusada pelo RLS).

## Achados
- Como diz a spec ("membro sem nenhuma atribuição recebe o role padrão"), quem recebe uma função só num workspace deixa de ter o
  Operador nos outros: o Supervisor do Atendimento fica sem acesso ao E-commerce. Tela e API concordam (a tela mostra "sem permissão").
  Se o produto preferir que o padrão valha onde nenhuma atribuição cobre o escopo, é uma linha em `effectivePermissions`.
- `proxies.list` exige `web.scrape` (escolher o perfil ao raspar, sem credenciais); criar, remover e testar exigem `proxies.manage`.

## Falta
- Nada da spec. Times e departamentos ficam na spec 133 (E1-007).
