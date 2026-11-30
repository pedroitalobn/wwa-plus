-- 0005 · Diretório de membros (pessoas e agentes), departamentos, times e a régua de visibilidade (spec 133, fase E1).

-- Régua da organização: "team" (padrão do doc 06 F3: cada um vê o seu e o do seu time) ou "open" (todo membro vê o workspace inteiro).
alter table organizations add column visibility_rule text not null default 'team'
  check (visibility_rule in ('team', 'open'));
grant update (visibility_rule) on organizations to wwa_app;

-- Diretório: uma linha por pessoa (espelha organization_members) e por agente (com pessoa responsável obrigatória).
create table members (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  kind text not null check (kind in ('person', 'agent')),
  user_id uuid,
  responsible_user_id uuid,
  name text check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  check ((kind = 'person') = (user_id is not null)),
  check ((kind = 'agent') = (responsible_user_id is not null)),
  check (kind = 'person' or name is not null),
  unique (organization_id, user_id),
  unique (id, kind),
  unique (id, organization_id),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id),
  foreign key (organization_id, user_id) references organization_members (organization_id, user_id) on delete cascade,
  foreign key (organization_id, responsible_user_id) references organization_members (organization_id, user_id)
);

-- Departamentos em árvore; o líder (opcional) é sempre uma pessoa da organização.
create table departments (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  parent_id uuid,
  name text not null check (char_length(name) between 1 and 80),
  lead_member_id uuid,
  lead_kind text check (lead_kind = 'person'),
  created_at timestamptz not null default now(),
  check ((lead_member_id is null) = (lead_kind is null)),
  check (parent_id is distinct from id),
  unique nulls not distinct (organization_id, parent_id, name),
  unique (id, organization_id),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id),
  foreign key (parent_id, organization_id) references departments (id, organization_id),
  foreign key (lead_member_id, organization_id) references members (id, organization_id),
  -- Se o líder sai do diretório, o departamento fica sem líder (as duas colunas voltam a nulo juntas).
  foreign key (lead_member_id, lead_kind) references members (id, kind) on delete set null
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null,
  department_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (department_id, name),
  unique (id, organization_id),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id),
  foreign key (department_id, organization_id) references departments (id, organization_id)
);

-- Quem está em cada time. Só pessoas lideram (o tipo do membro vem junto e a FK confere).
create table team_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  team_id uuid not null,
  member_id uuid not null,
  member_kind text not null,
  role text not null default 'member' check (role in ('member', 'lead')),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  check (role <> 'lead' or member_kind = 'person'),
  unique (team_id, member_id),
  foreign key (team_id, organization_id) references teams (id, organization_id) on delete cascade,
  foreign key (member_id, organization_id) references members (id, organization_id) on delete cascade,
  foreign key (member_id, member_kind) references members (id, kind)
);
create unique index team_memberships_one_primary on team_memberships (member_id) where is_primary;
create index team_memberships_by_member on team_memberships (member_id);

-- Pessoas que já são membros entram no diretório.
insert into members (partner_id, enterprise_id, organization_id, kind, user_id)
select o.partner_id, o.enterprise_id, m.organization_id, 'person', m.user_id
from organization_members m join organizations o on o.id = m.organization_id
on conflict do nothing;

-- Quem entra na organização ganha a linha no diretório (sair apaga em cascata).
grant select on organizations to wwa_owner;
create policy organizations_owner on organizations for select to wwa_owner using (true);
grant select, insert on members to wwa_owner;
grant select on departments, teams, team_memberships to wwa_owner;

create function wwa_sync_person_member() returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into members (partner_id, enterprise_id, organization_id, kind, user_id)
  select o.partner_id, o.enterprise_id, o.id, 'person', new.user_id from organizations o where o.id = new.organization_id
  on conflict do nothing;
  return new;
end
$$;
alter function wwa_sync_person_member() owner to wwa_owner;
create trigger organization_members_directory after insert on organization_members
  for each row execute function wwa_sync_person_member();

-- Árvore sem ciclo (e sem profundidade absurda).
create function wwa_department_no_cycle() returns trigger
language plpgsql
as $$
declare
  cursor_id uuid := new.parent_id;
  depth int := 0;
begin
  -- Mudanças de pai na mesma organização em fila: sem isso, A→B e B→A simultâneos leriam o pai antigo um do outro e fechariam um
  -- ciclo. Em READ COMMITTED a consulta abaixo, depois do lock, já enxerga o que a outra transação gravou.
  perform pg_advisory_xact_lock(hashtextextended('wwa.departments:' || new.organization_id::text, 0));
  while cursor_id is not null loop
    if cursor_id = new.id then
      raise exception 'departamento em ciclo' using errcode = '23514', constraint = 'departments_no_cycle';
    end if;
    depth := depth + 1;
    if depth > 16 then
      raise exception 'árvore de departamentos funda demais' using errcode = '23514', constraint = 'departments_no_cycle';
    end if;
    select d.parent_id into cursor_id from departments d where d.id = cursor_id;
  end loop;
  return new;
end
$$;
create trigger departments_no_cycle before insert or update of parent_id on departments
  for each row execute function wwa_department_no_cycle();

-- RLS: membros leem o diretório da organização; quem escreve é conferido por authz.can() (teams.manage) e o contexto precisa bater.
alter table members enable row level security;
alter table members force row level security;
create policy members_tenant on members for all to wwa_app
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));
create policy members_owner on members for all to wwa_owner using (true) with check (true);

alter table departments enable row level security;
alter table departments force row level security;
create policy departments_tenant on departments for all to wwa_app
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));
create policy departments_owner on departments for select to wwa_owner using (true);

alter table teams enable row level security;
alter table teams force row level security;
create policy teams_tenant on teams for all to wwa_app
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));
create policy teams_owner on teams for select to wwa_owner using (true);

alter table team_memberships enable row level security;
alter table team_memberships force row level security;
create policy team_memberships_tenant on team_memberships for all to wwa_app
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));
create policy team_memberships_owner on team_memberships for select to wwa_owner using (true);

grant select, insert, update, delete on members, departments, teams, team_memberships to wwa_app;

-- A régua (doc 06 F3): a pessoa do contexto vê o trabalho de `author`? Própria; régua aberta na organização; `wwa.sees_all` ligado pela
-- aplicação (permissão visibility.all); divide um time com o autor; lidera um departamento (ou um acima dele) de um time do autor.
create function wwa_sees_author(author uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select author = wwa_ctx_uuid('user_id')
    or coalesce(current_setting('wwa.sees_all', true), '') = 'on'
    or exists (
      select 1 from organizations o where o.id = wwa_ctx_uuid('organization_id') and o.visibility_rule = 'open'
    )
    or exists (
      select 1
        from team_memberships a
        join members ma on ma.id = a.member_id
        join team_memberships b on b.team_id = a.team_id
        join members mb on mb.id = b.member_id
       where a.organization_id = wwa_ctx_uuid('organization_id')
         and ma.user_id = wwa_ctx_uuid('user_id')
         and mb.user_id = author
    )
    or exists (
      with recursive led as (
        select d.id from departments d join members m on m.id = d.lead_member_id
         where d.organization_id = wwa_ctx_uuid('organization_id') and m.user_id = wwa_ctx_uuid('user_id')
        union
        select c.id from departments c join led on c.parent_id = led.id
      )
      select 1
        from led
        join teams t on t.department_id = led.id
        join team_memberships tm on tm.team_id = t.id
        join members m on m.id = tm.member_id
       where m.user_id = author
    )
$$;
alter function wwa_sees_author(uuid) owner to wwa_owner;
grant execute on function wwa_sees_author(uuid) to wwa_app;

-- Anotações passam a seguir a régua (o resto do contexto não muda).
drop policy notes_tenant on notes;
create policy notes_tenant on notes for all
  using (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
    and wwa_sees_author(created_by)
  )
  with check (
    organization_id = wwa_ctx_uuid('organization_id')
    and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env()
    and wwa_is_member(organization_id)
    and wwa_sees_author(created_by)
  );
