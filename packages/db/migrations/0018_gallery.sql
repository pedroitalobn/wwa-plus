-- 0018 · Galeria: vitrine de agentes prontos com versões revisadas, execuções gravadas e recibo de instalação (spec 137, fase E5-003).
-- O catálogo é da plataforma (sem tenant: a aplicação só lê); cada versão é um pacote fechado com impressão calculada pelo banco.

create table gallery_items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  kind text not null default 'agent' check (kind in ('agent')),
  area text not null check (area ~ '^[a-z_]{2,40}$'),
  publisher text not null default 'WWA',
  title jsonb not null check (jsonb_typeof(title) = 'object'),
  summary jsonb not null check (jsonb_typeof(summary) = 'object'),
  created_at timestamptz not null default now()
);

create table gallery_versions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references gallery_items (id),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  package jsonb not null check (jsonb_typeof(package) = 'object'),
  package_hash text not null default '',
  review_status text not null check (review_status in ('pending', 'approved', 'rejected')),
  review_reason text,
  reviewed_by text,
  reviewed_at timestamptz,
  changelog jsonb not null default '{}'::jsonb,
  recorded_runs jsonb not null default '{}'::jsonb check (jsonb_typeof(recorded_runs) = 'object'),
  created_at timestamptz not null default now(),
  unique (item_id, version),
  check (review_status = 'pending' or (reviewed_by is not null and reviewed_at is not null)),
  check (review_status <> 'rejected' or review_reason is not null)
);

-- Impressão do pacote (SHA-256 do JSON normalizado pelo jsonb) calculada pelo banco; o pacote nunca muda depois de publicado.
create function wwa_gallery_version_seal() returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and (new.package is distinct from old.package or new.version <> old.version or new.item_id <> old.item_id) then
    raise exception 'versão publicada não muda: publique outra versão' using errcode = '23514';
  end if;
  new.package_hash := encode(sha256(convert_to(new.package::text, 'UTF8')), 'hex');
  return new;
end
$$;
create trigger gallery_versions_seal before insert or update on gallery_versions
  for each row execute function wwa_gallery_version_seal();

grant select on gallery_items, gallery_versions to wwa_app;

-- Recibo de instalação por workspace: quem, qual versão e impressão, e com quais ferramentas (e o preço de desfazer de cada uma).
create table gallery_installations (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  workspace_id uuid not null,
  environment environment not null,
  item_id uuid not null references gallery_items (id),
  version_id uuid not null references gallery_versions (id),
  version text not null,
  package_hash text not null check (package_hash ~ '^[0-9a-f]{64}$'),
  agent_id uuid not null,
  permissions jsonb not null default '[]'::jsonb check (jsonb_typeof(permissions) = 'array'),
  installed_by uuid not null,
  installed_at timestamptz not null default now(),
  foreign key (agent_id, workspace_id) references agents (id, workspace_id),
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
alter table gallery_installations enable row level security;
alter table gallery_installations force row level security;
create policy gallery_installations_tenant on gallery_installations for all
  using (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  )
  with check (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
  );
grant select, insert on gallery_installations to wwa_app;

-- Itens oficiais da WWA (primeira leva da vitrine). Execuções gravadas com o modelo simulado: o pedido, os passos e a resposta.
insert into gallery_items (slug, area, title, summary) values
  ('atendente-primeiro-nivel', 'atendimento',
   '{"pt-BR": "Atendente de primeiro nível", "en": "First-line support agent", "es": "Agente de soporte de primer nivel"}',
   '{"pt-BR": "Responde dúvidas de prazo e status e confere o pedido antes de responder.", "en": "Answers delivery and status questions and checks the order before replying.", "es": "Responde dudas de plazo y estado y verifica el pedido antes de contestar."}'),
  ('qualificador-de-leads', 'comercial',
   '{"pt-BR": "Qualificador de leads", "en": "Lead qualifier", "es": "Calificador de leads"}',
   '{"pt-BR": "Faz as perguntas de qualificação e entrega o lead pronto para o vendedor.", "en": "Asks the qualification questions and hands the lead over ready for sales.", "es": "Hace las preguntas de calificación y entrega el lead listo para ventas."}'),
  ('conciliador-bancario', 'financas',
   '{"pt-BR": "Conciliador bancário", "en": "Bank reconciler", "es": "Conciliador bancario"}',
   '{"pt-BR": "Confere o extrato com os lançamentos e aponta o que não fecha.", "en": "Checks the statement against the ledger and flags what does not match.", "es": "Compara el extracto con los asientos y señala lo que no cuadra."}'),
  ('triagem-de-curriculos', 'rh',
   '{"pt-BR": "Triagem de currículos", "en": "Resume screening", "es": "Selección de currículums"}',
   '{"pt-BR": "Separa os currículos pelo perfil da vaga e sugere as entrevistas.", "en": "Sorts resumes by the job profile and suggests interviews.", "es": "Clasifica los currículums por el perfil del puesto y sugiere entrevistas."}');

insert into gallery_versions (item_id, version, package, review_status, review_reason, reviewed_by, reviewed_at, changelog, recorded_runs)
select i.id, v.version, v.package::jsonb, v.status, v.reason, v.reviewer, v.reviewed_at::timestamptz, v.changelog::jsonb, v.runs::jsonb
  from gallery_items i
  join (values
    ('atendente-primeiro-nivel', '1.0.0',
     '{"instructions": "Responda dúvidas de prazo e status com educação. Confira o pedido antes de responder.", "model": "simulated/scripted", "tools": ["check"]}',
     'approved', null, 'Equipe de revisão WWA', '2026-11-20T12:00:00Z',
     '{"pt-BR": "Primeira versão.", "en": "First version.", "es": "Primera versión."}',
     '{"pt-BR": [{"input": "Confira o pedido 4521 conciliado", "steps": ["Conferiu o pedido 4521"], "output": "Seu pedido 4521 está conferido e segue no prazo."}], "en": [{"input": "Check order 4521", "steps": ["Checked order 4521"], "output": "Your order 4521 is checked and on schedule."}], "es": [{"input": "Verifica el pedido 4521", "steps": ["Verificó el pedido 4521"], "output": "Tu pedido 4521 está verificado y dentro del plazo."}]}'),
    ('atendente-primeiro-nivel', '1.1.0',
     '{"instructions": "Responda dúvidas de prazo e status com educação. Confira o pedido antes de responder e diga o próximo passo.", "model": "simulated/scripted", "tools": ["check", "wait"]}',
     'approved', null, 'Equipe de revisão WWA', '2026-11-28T12:00:00Z',
     '{"pt-BR": "Diz o próximo passo ao cliente.", "en": "Tells the customer the next step.", "es": "Indica al cliente el próximo paso."}',
     '{"pt-BR": [{"input": "Onde está o pedido 4521?", "steps": ["Conferiu o pedido 4521", "Consultou a transportadora"], "output": "O pedido 4521 saiu ontem e chega amanhã. Próximo passo: você recebe o código de rastreio por e-mail."}], "en": [{"input": "Where is order 4521?", "steps": ["Checked order 4521", "Asked the carrier"], "output": "Order 4521 shipped yesterday and arrives tomorrow. Next step: you will get the tracking code by email."}], "es": [{"input": "¿Dónde está el pedido 4521?", "steps": ["Verificó el pedido 4521", "Consultó la transportadora"], "output": "El pedido 4521 salió ayer y llega mañana. Próximo paso: recibirás el código de seguimiento por correo."}]}'),
    ('atendente-primeiro-nivel', '1.2.0',
     '{"instructions": "Versão em revisão.", "model": "simulated/scripted", "tools": ["check", "send_email"]}',
     'pending', null, null, null,
     '{"pt-BR": "Envia o rastreio por e-mail.", "en": "Sends tracking by email.", "es": "Envía el seguimiento por correo."}',
     '{}'),
    ('qualificador-de-leads', '1.0.0',
     '{"instructions": "Faça as perguntas de qualificação (orçamento, prazo, decisão) e resuma para o vendedor.", "model": "simulated/scripted", "tools": []}',
     'approved', null, 'Equipe de revisão WWA', '2026-11-22T12:00:00Z',
     '{"pt-BR": "Primeira versão.", "en": "First version.", "es": "Primera versión."}',
     '{"pt-BR": [{"input": "Lead: loja de roupas, 3 unidades", "steps": ["Perguntou orçamento, prazo e quem decide"], "output": "Lead qualificado: orçamento definido, compra em 30 dias, decisão da sócia."}], "en": [{"input": "Lead: clothing store, 3 locations", "steps": ["Asked budget, timing and decision maker"], "output": "Qualified lead: budget set, buying in 30 days, the partner decides."}], "es": [{"input": "Lead: tienda de ropa, 3 sucursales", "steps": ["Preguntó presupuesto, plazo y quién decide"], "output": "Lead calificado: presupuesto definido, compra en 30 días, decide la socia."}]}'),
    ('conciliador-bancario', '1.0.0',
     '{"instructions": "Confira o extrato com os lançamentos. Aponte o que não fecha com o esperado e o visto.", "model": "simulated/scripted", "tools": ["check"]}',
     'approved', null, 'Equipe de revisão WWA', '2026-11-25T12:00:00Z',
     '{"pt-BR": "Primeira versão.", "en": "First version.", "es": "Primera versión."}',
     '{"pt-BR": [{"input": "Confira a conciliação de novembro", "steps": ["Conferiu 214 lançamentos"], "output": "Fechou, menos uma tarifa de R$ 12,90 sem lançamento no ERP."}], "en": [{"input": "Check the November reconciliation", "steps": ["Checked 214 entries"], "output": "It matches, except a 12.90 fee missing in the ERP."}], "es": [{"input": "Verifica la conciliación de noviembre", "steps": ["Verificó 214 asientos"], "output": "Cuadra, salvo una comisión de 12,90 sin asiento en el ERP."}]}'),
    ('triagem-de-curriculos', '1.0.0',
     '{"instructions": "Separe os currículos pelo perfil da vaga e sugira quem entrevistar, com o motivo.", "model": "simulated/scripted", "tools": []}',
     'approved', null, 'Equipe de revisão WWA', '2026-11-26T12:00:00Z',
     '{"pt-BR": "Primeira versão.", "en": "First version.", "es": "Primera versión."}',
     '{"pt-BR": [{"input": "Vaga: analista financeiro, 40 currículos", "steps": ["Leu os 40 currículos", "Comparou com o perfil da vaga"], "output": "6 currículos aderentes; sugiro entrevistar 3, com os motivos ao lado de cada um."}], "en": [{"input": "Job: financial analyst, 40 resumes", "steps": ["Read the 40 resumes", "Compared them with the job profile"], "output": "6 matching resumes; I suggest interviewing 3, with the reasons next to each."}], "es": [{"input": "Puesto: analista financiero, 40 currículums", "steps": ["Leyó los 40 currículums", "Los comparó con el perfil del puesto"], "output": "6 currículums adecuados; sugiero entrevistar a 3, con los motivos de cada uno."}]}')
  ) as v(slug, version, package, status, reason, reviewer, reviewed_at, changelog, runs) on v.slug = i.slug;
