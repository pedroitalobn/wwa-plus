import {
  type BillingAccount,
  type BillingTx,
  FREE_CYCLE_MS,
  type LedgerEntry,
  type PaymentProviderId,
  type Plan,
  RATES,
  type RatedResource,
} from "@wwa/core";
import type pg from "pg";

interface AccountRow {
  id: string;
  organization_id: string;
  plan_key: string;
  holder_user_id: string;
  status: BillingAccount["status"];
  provider: PaymentProviderId | null;
  cycle_start: Date;
  cycle_end: Date;
}

const ACCOUNT = "id, organization_id, plan_key, holder_user_id, status, provider, cycle_start, cycle_end";

const toAccount = (r: AccountRow): BillingAccount => ({
  organizationId: r.organization_id,
  planKey: r.plan_key,
  holderUserId: r.holder_user_id,
  status: r.status,
  provider: r.provider,
  cycleStart: r.cycle_start,
  cycleEnd: r.cycle_end,
});

interface PlanRow {
  key: string;
  name: string;
  price_usd_cents: number;
  credits_per_cycle: number;
  max_organizations: number;
  max_people: number;
  max_agents: number;
}

const toPlan = (r: PlanRow): Plan => ({
  key: r.key,
  name: r.name,
  priceUsdCents: r.price_usd_cents,
  creditsPerCycle: r.credits_per_cycle,
  limits: { organizations: r.max_organizations, people: r.max_people, agents: r.max_agents },
});

/**
 * Operações de cobrança numa transação já aberta com o contexto da organização (spec 005). A conta é travada (`for update`) em toda
 * operação: leituras, renovação e débitos da mesma organização entram em fila e o saldo nunca é gasto duas vezes.
 */
export function billingOps(c: pg.PoolClient, organizationId: string, now: () => Date = () => new Date()) {
  const post = async (
    account: AccountRow,
    cycleStart: Date,
    entry: {
      kind: LedgerEntry["kind"];
      amount: number;
      reason: string;
      reference: string;
      actorId?: string | null;
      workspaceId?: string | null;
    },
  ) =>
    (
      await c.query(
        `insert into credit_ledger (organization_id, account_id, cycle_start, kind, amount, reason, reference, actor_id, used_in_workspace_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (account_id, reference) do nothing`,
        [
          organizationId,
          account.id,
          cycleStart,
          entry.kind,
          entry.amount,
          entry.reason,
          entry.reference,
          entry.actorId ?? null,
          entry.workspaceId ?? null,
        ],
      )
    ).rowCount === 1;

  const creditsOf = async (planKey: string) =>
    (await c.query<{ credits_per_cycle: number }>("select credits_per_cycle from plans where key = $1", [planKey]))
      .rows[0]?.credits_per_cycle ?? 0;

  const balance = async (account: AccountRow, cycleStart = account.cycle_start) =>
    Number(
      (
        await c.query<{ total: string }>(
          "select coalesce(sum(amount), 0) as total from credit_ledger where account_id = $1 and cycle_start = $2",
          [account.id, cycleStart],
        )
      ).rows[0]?.total ?? 0,
    );

  const grantCycle = async (account: AccountRow, planKey: string, cycleStart: Date, reference: string) => {
    const credits = await creditsOf(planKey);
    if (credits > 0)
      await post(account, cycleStart, { kind: "grant", amount: credits, reason: `plan.${planKey}`, reference });
  };

  const expireLeft = async (account: AccountRow, reference: string, reason: string) => {
    const left = await balance(account);
    if (left > 0) await post(account, account.cycle_start, { kind: "expire", amount: -left, reason, reference });
  };

  /** Trava a conta (criando a do Free na primeira vez, titular: uma dona) e vira o ciclo vencido do Free. */
  const lock = async (): Promise<AccountRow> => {
    const select = async () =>
      (
        await c.query<AccountRow>(`select ${ACCOUNT} from billing_accounts where organization_id = $1 for update`, [
          organizationId,
        ])
      ).rows[0];
    let row = await select();
    if (row === undefined) {
      const start = new Date(Math.floor(now().getTime() / 1000) * 1000);
      const created = (
        await c.query<AccountRow>(
          `insert into billing_accounts (partner_id, enterprise_id, organization_id, holder_user_id, plan_key, cycle_start, cycle_end)
           select o.partner_id, o.enterprise_id, o.id,
                  (select m.user_id from organization_members m where m.organization_id = o.id
                    order by (m.role = 'owner') desc, m.user_id limit 1),
                  'free', $2, $3
             from organizations o where o.id = $1
           on conflict (organization_id) do nothing
           returning ${ACCOUNT}`,
          [organizationId, start, new Date(start.getTime() + FREE_CYCLE_MS)],
        )
      ).rows[0];
      if (created !== undefined) await grantCycle(created, "free", created.cycle_start, `cycle:${start.toISOString()}`);
      row = await select();
      if (row === undefined) throw new Error("conta de cobrança não encontrada");
    }
    while (row.plan_key === "free" && now().getTime() >= row.cycle_end.getTime()) {
      await expireLeft(row, `expire:${row.cycle_start.toISOString()}`, "cycle.expired");
      const start: Date = row.cycle_end;
      const end = new Date(start.getTime() + FREE_CYCLE_MS);
      await c.query("update billing_accounts set cycle_start = $2, cycle_end = $3, updated_at = now() where id = $1", [
        row.id,
        start,
        end,
      ]);
      row = { ...row, cycle_start: start, cycle_end: end };
      await grantCycle(row, "free", start, `cycle:${start.toISOString()}`);
    }
    return row;
  };

  const used = async (account: AccountRow, reference: string) =>
    (await c.query("select 1 from credit_ledger where account_id = $1 and reference = $2", [account.id, reference]))
      .rowCount === 1;

  const tx: Omit<BillingTx, "appendAudit"> = {
    async view(ledgerLimit) {
      const account = await lock();
      const plans = await c.query<PlanRow>(
        "select key, name, price_usd_cents, credits_per_cycle, max_organizations, max_people, max_agents from plans where active order by sort, key",
      );
      const ledger = await c.query<{
        id: string;
        kind: LedgerEntry["kind"];
        amount: number;
        reason: string;
        actor_id: string | null;
        created_at: Date;
      }>(
        `select id, kind, amount, reason, actor_id, created_at from credit_ledger where account_id = $1
          order by created_at desc, id desc limit $2`,
        [account.id, ledgerLimit],
      );
      return {
        account: toAccount(account),
        plans: plans.rows.map(toPlan),
        balance: await balance(account),
        ledger: ledger.rows.map((e) => ({
          id: e.id,
          kind: e.kind,
          amount: e.amount,
          reason: e.reason,
          actorId: e.actor_id,
          createdAt: e.created_at,
        })),
      };
    },
    async applySubscription(input) {
      const account = await lock();
      if (await used(account, input.reference)) return false;
      await expireLeft(account, `expire:${input.reference}`, "cycle.replaced");
      await c.query(
        `update billing_accounts set plan_key = $2, holder_user_id = $3, status = 'active', provider = $4,
                provider_customer_id = $5, provider_subscription_id = $6, cycle_start = $7, cycle_end = $8, updated_at = now()
          where id = $1`,
        [
          account.id,
          input.planKey,
          input.holderUserId,
          input.provider,
          input.customerId,
          input.subscriptionId,
          input.cycleStart,
          input.cycleEnd,
        ],
      );
      await grantCycle({ ...account, cycle_start: input.cycleStart }, input.planKey, input.cycleStart, input.reference);
      return true;
    },
    async cancelSubscription({ reference }) {
      const account = await lock();
      if (account.plan_key === "free" || (await used(account, reference))) return false;
      await expireLeft(account, `expire:${reference}`, "plan.canceled");
      const start = new Date(Math.floor(now().getTime() / 1000) * 1000);
      await c.query(
        `update billing_accounts set plan_key = 'free', status = 'active', provider = null, provider_customer_id = null,
                provider_subscription_id = null, cycle_start = $2, cycle_end = $3, updated_at = now() where id = $1`,
        [account.id, start, new Date(start.getTime() + FREE_CYCLE_MS)],
      );
      await grantCycle({ ...account, cycle_start: start }, "free", start, reference);
      return true;
    },
  };

  return {
    tx,
    /** Débito pela tabela de tarifas; `exhausted` sem lançar nada se o saldo do ciclo não cobre. */
    async charge(input: {
      resource: RatedResource;
      units: number;
      reference: string;
      actorId: string;
      workspaceId: string;
    }): Promise<"ok" | "exhausted"> {
      const account = await lock();
      const cost = RATES[input.resource] * input.units;
      if ((await balance(account)) < cost) return "exhausted";
      await post(account, account.cycle_start, {
        kind: "consume",
        amount: -cost,
        reason: input.resource,
        reference: input.reference,
        actorId: input.actorId,
        workspaceId: input.workspaceId,
      });
      return "ok";
    },
    async refund(input: { resource: RatedResource; reference: string; actorId: string; workspaceId: string }) {
      const account = await lock();
      const original = (
        await c.query<{ amount: number; cycle_start: Date }>(
          "select amount, cycle_start from credit_ledger where account_id = $1 and reference = $2 and kind = 'consume'",
          [account.id, input.reference],
        )
      ).rows[0];
      if (original === undefined) return;
      await post(account, original.cycle_start, {
        kind: "refund",
        amount: -original.amount,
        reason: input.resource,
        reference: `refund:${input.reference}`,
        actorId: input.actorId,
        workspaceId: input.workspaceId,
      });
    },
  };
}
