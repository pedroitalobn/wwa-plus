-- 0027 · Onboarding com site e CNPJ (spec 105, fase E5-006). A WWA é o parceiro padrão (doc 06 F1): uma empresa que se cadastra sozinha
-- vira uma Enterprise com uma organização e um workspace, sob esse parceiro, com quem criou como dono. O perfil da empresa lido do site e
-- do CNPJ e as sugestões de áreas e conexões ficam na organização.

insert into partners (id, slug, name) values ('00000000-0000-4000-8000-000000000001', 'wwa', 'WWA') on conflict do nothing;

alter table organizations add column website text check (char_length(website) <= 300);
alter table organizations add column tax_id text check (tax_id ~ '^[0-9]{14}$');
alter table organizations add column company_profile jsonb;
alter table organizations add column suggestions jsonb;

grant insert on enterprises, organizations, workspaces, organization_members to wwa_owner;
create policy enterprises_owner_insert on enterprises for insert to wwa_owner with check (true);
create policy organizations_owner_insert on organizations for insert to wwa_owner with check (true);
create policy workspaces_owner_insert on workspaces for insert to wwa_owner with check (true);
create policy organization_members_owner_insert on organization_members for insert to wwa_owner with check (true);

-- Cria a Enterprise, a organização, o workspace "Principal" e a membresia de dono para a pessoa do contexto (a identidade que a API
-- conferiu). O diretório ganha a pessoa pelo gatilho da 0005. Devolve a organização e o workspace.
create function wwa_create_organization(org_name text, org_slug text, org_country text, org_website text, org_tax_id text,
                                        profile jsonb, org_suggestions jsonb)
returns table (organization_id uuid, workspace_id uuid)
language plpgsql volatile security definer set search_path = public
as $$
declare
  creator uuid := wwa_ctx_uuid('user_id');
  partner uuid := '00000000-0000-4000-8000-000000000001';
  ent uuid;
  org uuid;
  ws uuid;
begin
  if creator is null or not exists (select 1 from users where id = creator) then
    raise exception 'sem identidade' using errcode = '42501';
  end if;
  insert into enterprises (partner_id, name) values (partner, left(trim(org_name), 120)) returning id into ent;
  insert into organizations (enterprise_id, partner_id, slug, name, country, website, tax_id, company_profile, suggestions)
  values (ent, partner, org_slug, left(trim(org_name), 120), org_country, org_website, org_tax_id, profile, org_suggestions)
  returning id into org;
  insert into workspaces (organization_id, enterprise_id, partner_id, slug, name)
  values (org, ent, partner, 'principal', 'Principal') returning id into ws;
  insert into organization_members (organization_id, user_id, role) values (org, creator, 'owner');
  insert into organization_audit_log (partner_id, enterprise_id, organization_id, actor_id, action, target_type, target_id, data)
  values (partner, ent, org, creator, 'organization.created', 'organization', org,
          jsonb_build_object('website', org_website, 'taxId', org_tax_id));
  return query select org, ws;
end
$$;
alter function wwa_create_organization(text, text, text, text, text, jsonb, jsonb) owner to wwa_owner;
grant execute on function wwa_create_organization(text, text, text, text, text, jsonb, jsonb) to wwa_app;
