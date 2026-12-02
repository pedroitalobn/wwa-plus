-- 0006 · Planos, conta de cobrança e ledger de créditos (spec 005, fase E2-001). Assinatura, saldo e ledger são nossos; o provedor de
-- pagamento só processa a cobrança (ADR 024).

-- Catálogo de planos (global, sem tenant). Valores aceitos em docs/99 #13; o backoffice (spec 008) passa a editá-los.
create table plans (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null,
  price_usd_cents integer not null check (price_usd_cents >= 0),
  credits_per_cycle integer not null check (credits_per_cycle >= 0),
  max_organizations integer not null check (max_organizations > 0),
  max_people integer not null check (max_people > 0),
  max_agents integer not null check (max_agents >= 0),
  sort integer not null default 0,
  active boolean not null default true
);

insert into plans (key, name, price_usd_cents, credits_per_cycle, max_organizations, max_people, max_agents, sort) values
  ('free', 'Free', 0, 100, 1, 3, 2, 0),
  ('pro', 'Pro', 2900, 2000, 3, 10, 10, 1),
  ('business', 'Business', 9900, 10000, 10, 50, 50, 2);

grant select on plans to wwa_app;

-- Conta de cobrança: uma por organização nesta fase (a consolidada na Enterprise vem depois). Sempre com uma pessoa titular.
create table billing_accounts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null,
  enterprise_id uuid not null,
  organization_id uuid not null unique,
  holder_user_id uuid not null,
  plan_key text not null references plans (key),
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled')),
  provider text check (provider in ('stripe', 'simulated')),
  provider_customer_id text,
  provider_subscription_id text,
  cycle_start timestamptz not null,
  cycle_end timestamptz not null,
  updated_at timestamptz not null default now(),
  check (cycle_end > cycle_start),
  unique (id, organization_id),
  foreign key (organization_id, enterprise_id, partner_id) references organizations (id, enterprise_id, partner_id),
  foreign key (organization_id, holder_user_id) references organization_members (organization_id, user_id)
);
create unique index billing_accounts_subscription on billing_accounts (provider, provider_subscription_id)
  where provider_subscription_id is not null;

-- Ledger imutável (só inserção). O saldo do ciclo é a soma dos lançamentos com o `cycle_start` da conta. A referência dá idempotência:
-- o mesmo aviso do provedor ou o mesmo uso nunca lançam duas vezes.
create table credit_ledger (
  id uuid primary key default gen_random_uuid(),
  -- Ordem de lançamento: lançamentos da mesma transação têm o mesmo created_at.
  seq bigint generated always as identity,
  organization_id uuid not null,
  account_id uuid not null,
  cycle_start timestamptz not null,
  kind text not null check (kind in ('grant', 'consume', 'refund', 'expire', 'adjust')),
  amount integer not null check (amount <> 0),
  reason text not null check (char_length(reason) between 1 and 80),
  reference text not null check (char_length(reference) between 1 and 200),
  actor_id uuid,
  used_in_workspace_id uuid,
  created_at timestamptz not null default now(),
  check ((kind in ('grant', 'refund') and amount > 0) or (kind in ('consume', 'expire') and amount < 0) or kind = 'adjust'),
  unique (account_id, reference),
  foreign key (account_id, organization_id) references billing_accounts (id, organization_id)
);
create index credit_ledger_by_cycle on credit_ledger (account_id, cycle_start);

-- Contas Free para as organizações que já existem (titular: uma dona), com os créditos do primeiro ciclo.
insert into billing_accounts (partner_id, enterprise_id, organization_id, holder_user_id, plan_key, cycle_start, cycle_end)
select o.partner_id, o.enterprise_id, o.id,
       (select m.user_id from organization_members m where m.organization_id = o.id and m.role = 'owner' order by m.user_id limit 1),
       'free', date_trunc('second', now()), date_trunc('second', now()) + interval '30 days'
from organizations o
where exists (select 1 from organization_members m where m.organization_id = o.id and m.role = 'owner');

insert into credit_ledger (organization_id, account_id, cycle_start, kind, amount, reason, reference)
select a.organization_id, a.id, a.cycle_start, 'grant', p.credits_per_cycle, 'plan.' || p.key,
       'cycle:' || to_char(a.cycle_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
from billing_accounts a join plans p on p.key = a.plan_key
where p.credits_per_cycle > 0;

-- RLS: membros da organização leem e lançam (a raspagem de qualquer membro debita); quem gere a cobrança é conferido por authz.can()
-- (billing.manage) na aplicação.
alter table billing_accounts enable row level security;
alter table billing_accounts force row level security;
create policy billing_accounts_tenant on billing_accounts for all to wwa_app
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));

alter table credit_ledger enable row level security;
alter table credit_ledger force row level security;
create policy credit_ledger_tenant on credit_ledger for all to wwa_app
  using (wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and wwa_is_member(organization_id));

grant select, insert, update on billing_accounts to wwa_app;
-- Ledger: sem update nem delete para a aplicação (imutável).
grant select, insert on credit_ledger to wwa_app;
