-- 0030 · Entrada por usuário, celular e link (spec 164): nome de usuário e celular na pessoa, para os plugins `username` e
-- `phone-number` do Better Auth. O número de celular fica só com o serviço de auth (`wwa_auth`); a API de negócio não o lê.

alter table users
  add column username text,
  add column display_username text,
  add column phone_number text,
  add column phone_number_verified boolean not null default false;

-- Sugestão de nome de usuário: o nome sem acento nem espaço (senão a parte do e-mail antes do @), 3 a 21 caracteres; se já existe,
-- ganha um sufixo curto. Vale para toda inserção sem nome de usuário (cadastro, semente, super admin), num lugar só.
create function wwa_suggest_username(person_name text, person_email text) returns text
  language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  stem text;
  candidate text;
begin
  stem := regexp_replace(
    translate(lower(coalesce(person_name, '')), 'áàâãäåéèêëíìîïóòôõöúùûüçñý', 'aaaaaaeeeeiiiiooooouuuucny'), '[^a-z0-9]', '', 'g');
  if char_length(stem) < 3 then
    stem := regexp_replace(lower(split_part(coalesce(person_email, ''), '@', 1)), '[^a-z0-9_.]', '', 'g');
  end if;
  if char_length(stem) < 3 then
    stem := 'user';
  end if;
  stem := left(stem, 21);
  candidate := stem;
  for attempt in 1..20 loop
    exit when not exists (select 1 from users where username = candidate);
    candidate := stem || '_' || left(md5(random()::text || clock_timestamp()::text), 4 + attempt / 5);
  end loop;
  return candidate;
end
$$;

create function wwa_users_username() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.username is null then
    new.username := wwa_suggest_username(new.name, new.email);
  end if;
  if new.display_username is null then
    new.display_username := new.username;
  end if;
  return new;
end
$$;

create trigger users_username before insert on users for each row execute function wwa_users_username();

-- Contas que já existiam, uma a uma (cada sugestão vê as anteriores).
do $$
declare
  person record;
begin
  for person in select id, name, email from users where username is null order by created_at, id loop
    update users set username = wwa_suggest_username(person.name, person.email) where id = person.id;
    update users set display_username = username where id = person.id;
  end loop;
end
$$;

alter table users
  alter column username set not null,
  add constraint users_username_format check (username ~ '^[a-z0-9_.]{3,30}$'),
  add constraint users_display_username_length check (display_username is null or char_length(display_username) <= 30),
  add constraint users_phone_number_format check (phone_number is null or phone_number ~ '^\+[1-9][0-9]{7,14}$');
create unique index users_username_key on users (username);
create unique index users_phone_number_key on users (phone_number) where phone_number is not null;

-- A API de negócio lê da pessoa só o que mostra; o celular fica de fora.
revoke select on users from wwa_app;
grant select (id, email, name, created_at, email_verified, image, updated_at, two_factor_enabled, username, display_username)
  on users to wwa_app;
revoke all on function wwa_suggest_username(text, text) from public;
grant execute on function wwa_suggest_username(text, text) to wwa_auth;
