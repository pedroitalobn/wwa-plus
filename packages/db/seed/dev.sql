-- Semente de desenvolvimento (spec 002, contracts/dev-identity.md). Idempotente: ids fixos e "on conflict do nothing".
-- Roda com o papel dono (ignora RLS); nunca em produção.

insert into partners (id, slug, name) values
  ('00000000-0000-4000-8000-000000000001', 'wwa', 'WWA')
on conflict do nothing;

insert into enterprises (id, partner_id, name) values
  ('00000000-0000-4000-8000-0000000000a0', '00000000-0000-4000-8000-000000000001', 'Grupo Alfa'),
  ('00000000-0000-4000-8000-0000000000b0', '00000000-0000-4000-8000-000000000001', 'Beta')
on conflict do nothing;

insert into organizations (id, enterprise_id, partner_id, slug, name, country) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a0', '00000000-0000-4000-8000-000000000001',
   'alfa-varejo', 'Alfa Varejo', 'BR'),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a0', '00000000-0000-4000-8000-000000000001',
   'alfa-logistica', 'Alfa Logística', 'BR'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000b0', '00000000-0000-4000-8000-000000000001',
   'beta-servicos', 'Beta Serviços', 'MX')
on conflict do nothing;

insert into workspaces (id, organization_id, enterprise_id, partner_id, slug, name) values
  ('00000000-0000-4000-8000-00000000a101', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a0',
   '00000000-0000-4000-8000-000000000001', 'atendimento', 'Atendimento'),
  ('00000000-0000-4000-8000-00000000a102', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a0',
   '00000000-0000-4000-8000-000000000001', 'e-commerce', 'E-commerce'),
  ('00000000-0000-4000-8000-00000000a201', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a0',
   '00000000-0000-4000-8000-000000000001', 'operacoes', 'Operações'),
  ('00000000-0000-4000-8000-00000000b101', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000b0',
   '00000000-0000-4000-8000-000000000001', 'suporte', 'Suporte')
on conflict do nothing;

insert into users (id, email, name) values
  ('00000000-0000-4000-8000-00000000aaaa', 'ana@alfa.example', 'Ana Alfa'),
  ('00000000-0000-4000-8000-00000000bbbb', 'bruno@beta.example', 'Bruno Beta')
on conflict do nothing;

insert into organization_members (organization_id, user_id) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000aaaa'),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000aaaa'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-00000000bbbb')
on conflict do nothing;

-- Uma anotação em live e uma em test por workspace (só se o workspace ainda não tem nenhuma).
insert into notes (partner_id, enterprise_id, organization_id, workspace_id, environment, title, body, created_by)
select w.partner_id, w.enterprise_id, w.organization_id, w.id, e.env, w.name || ' · ' || e.env, '',
       m.user_id
from workspaces w
cross join (values ('live'::environment), ('test'::environment)) as e (env)
join lateral (
  select user_id from organization_members where organization_id = w.organization_id order by user_id limit 1
) m on true
where not exists (select 1 from notes n where n.workspace_id = w.id);

-- Spec 003: pessoas da semente com e-mail confirmado e donos das organizações.
update users set email_verified = true
where id in ('00000000-0000-4000-8000-00000000aaaa', '00000000-0000-4000-8000-00000000bbbb') and not email_verified;

update organization_members set role = 'owner'
where role <> 'owner'
  and (organization_id, user_id) in (
    ('00000000-0000-4000-8000-0000000000a1'::uuid, '00000000-0000-4000-8000-00000000aaaa'::uuid),
    ('00000000-0000-4000-8000-0000000000a2'::uuid, '00000000-0000-4000-8000-00000000aaaa'::uuid),
    ('00000000-0000-4000-8000-0000000000b1'::uuid, '00000000-0000-4000-8000-00000000bbbb'::uuid)
  );

-- Spec 004: um membro comum (sem atribuição de função) na Alfa Varejo, para ver o efeito das permissões.
insert into users (id, email, name, email_verified) values
  ('00000000-0000-4000-8000-00000000cccc', 'caio@alfa.example', 'Caio Colaborador', true)
on conflict do nothing;
insert into organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000cccc', 'member')
on conflict do nothing;

-- Spec 133: outra pessoa comum na Alfa Varejo, para ver a régua de visibilidade entre colegas sem time em comum.
insert into users (id, email, name, email_verified) values
  ('00000000-0000-4000-8000-00000000dddd', 'duda@alfa.example', 'Duda Atendente', true)
on conflict do nothing;
insert into organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000dddd', 'member')
on conflict do nothing;

-- Spec 008: staff da WWA para o backoffice (não são membros de nenhuma organização).
insert into users (id, email, name, email_verified) values
  ('00000000-0000-4000-8000-0000000005f1', 'sofia@wwa.example', 'Sofia Suporte', true),
  ('00000000-0000-4000-8000-0000000005f2', 'sergio@wwa.example', 'Sérgio Super Admin', true)
on conflict do nothing;
insert into staff_members (user_id, role) values
  ('00000000-0000-4000-8000-0000000005f1', 'support'),
  ('00000000-0000-4000-8000-0000000005f2', 'super_admin')
on conflict do nothing;

-- Spec 105: uma pessoa recém-cadastrada, sem organização, para o onboarding com site e CNPJ.
insert into users (id, email, name, email_verified) values
  ('00000000-0000-4000-8000-0000000000e1', 'olga@nova.example', 'Olga Onboarding', true)
on conflict do nothing;
