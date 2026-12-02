-- 0019 · Agente como membro do diretório (spec 134, fase E5-007): todo agente ganha a linha de membro do tipo agente, com quem o criou como
-- responsável, para aparecer nos times ao lado das pessoas e em "Meus agentes".

alter table agents add column member_id uuid;
alter table agents add constraint agents_member_fk foreign key (member_id) references members (id);
create unique index agents_member_unique on agents (member_id) where member_id is not null;

-- Cria o membro antes de gravar o agente (o papel dono escreve no diretório).
create function wwa_agent_directory_member() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  member uuid;
begin
  if new.member_id is null then
    insert into members (partner_id, enterprise_id, organization_id, kind, responsible_user_id, name)
    values (new.partner_id, new.enterprise_id, new.organization_id, 'agent', new.created_by, left(new.name, 120))
    returning id into member;
    new.member_id := member;
  end if;
  return new;
end
$$;
alter function wwa_agent_directory_member() owner to wwa_owner;
create trigger agents_directory_member before insert on agents
  for each row execute function wwa_agent_directory_member();

-- Agentes que já existiam.
do $$
declare
  a record;
  member uuid;
begin
  for a in select * from agents where member_id is null loop
    insert into members (partner_id, enterprise_id, organization_id, kind, responsible_user_id, name)
    values (a.partner_id, a.enterprise_id, a.organization_id, 'agent', a.created_by, left(a.name, 120))
    returning id into member;
    update agents set member_id = member where id = a.id;
  end loop;
end
$$;
