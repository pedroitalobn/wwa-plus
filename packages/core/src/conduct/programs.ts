import { Effect } from "effect";
import type { BuilderLocale } from "../builder/types.ts";
import { isTimezone } from "../insights/schedule.ts";
import { pickModel } from "../models/curation.ts";
import { workspaceModels } from "../models/programs.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext, TenantTx } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import { type SimulateDeps, simulateStep } from "../workflows/simulate.ts";
import { COMPILE_PROMPT, parseCheck, readRule } from "./compile.ts";
import { scenariosOf } from "./lab.ts";
import { actionFinding, checkProblem } from "./match.ts";
import {
  type ConductCheck,
  type ConductRule,
  type ConductScenario,
  type ConductTrial,
  type ConductVersion,
  MAX_RULES,
} from "./types.ts";

type Base = { readonly version: number; readonly revision: number };
const inTenant = <A>(store: TenancyStore, ctx: TenantContext, work: (tx: TenantTx) => Promise<A>) =>
  Effect.tryPromise({ try: () => store.inTenant(ctx, work), catch: (cause) => new Unavailable({ cause }) });
const tidy = (text: string) => text.replace(/[\s\p{Cc}]+/gu, " ").trim();
const tidyCheck = (check: ConductCheck): ConductCheck =>
  "about" in check ? { ...check, about: check.about.map(tidy) } : check;
const HISTORY = 30;

const situations = (rules: readonly ConductRule[], locale: BuilderLocale, now: Date) =>
  scenariosOf(rules, locale, now, (check, at) => actionFinding([{ id: "", text: "", check }], {}, at) === null);

const allTried = (draft: ConductVersion, scenarios: readonly ConductScenario[]) =>
  scenarios.every(({ id }) => {
    const trial = draft.trials[id];
    return trial !== undefined && trial.result !== "overblocked";
  });

export interface ConductView {
  /** A mais nova: o rascunho, se houver um; `null` antes da primeira regra. */
  readonly current: ConductVersion | null;
  /** As que valem agora. */
  readonly published: ConductVersion | null;
  readonly scenarios: readonly ConductScenario[];
  readonly history: readonly ConductVersion[];
  /** O rascunho pode ser publicado. */
  readonly ready: boolean;
}
export const getConduct = (store: TenancyStore, ctx: TenantContext, locale: BuilderLocale, now = new Date()) =>
  Effect.map(
    inTenant(store, ctx, (tx) => tx.listConductVersions(HISTORY)),
    (all): ConductView => {
      const current = all[0] ?? null;
      const scenarios = situations(current?.rules ?? [], locale, now);
      return {
        current,
        published: all.find((v) => v.publishedAt !== null) ?? null,
        scenarios,
        history: all,
        ready: current !== null && current.publishedAt === null && allTried(current, scenarios),
      };
    },
  );

/** Da frase à regra com a verificação (US1). Não grava: a pessoa vê e ajusta antes. */
export const compileRule = (deps: SimulateDeps, ctx: TenantContext, input: { text: string; timezone: string }) =>
  Effect.gen(function* () {
    const text = tidy(input.text);
    if (text.length < 5 || text.length > 500) return yield* Effect.fail(new InvalidInput({ field: "text" }));
    if (!isTimezone(input.timezone)) return yield* Effect.fail(new InvalidInput({ field: "timezone" }));
    const made = (check: ConductCheck, by: "guide" | "model") => ({
      rule: { id: `r${crypto.randomUUID().slice(0, 8)}`, text, check } satisfies ConductRule,
      by,
    });
    const guide = made(readRule(text, input.timezone), "guide");
    if (deps.models === undefined) return guide;
    const { providers, entries } = yield* workspaceModels(deps.models, ctx);
    const pick = pickModel("team/economy", { area: "chefe", work: "operations" }, entries);
    const provider = providers.find((p) => p.entries?.some((e) => e.id === pick?.entry.id));
    if (pick === null || provider === undefined) return guide;
    const answer = yield* Effect.promise(() =>
      provider
        .complete({
          model: pick.entry.id,
          messages: [
            { role: "system", content: COMPILE_PROMPT },
            { role: "user", content: text },
          ],
          tools: [],
          effort: pick.effort,
          signal: AbortSignal.timeout(deps.timeoutMs ?? 45_000),
        })
        .catch(() => null),
    );
    const check = answer?.turn.type === "final" ? parseCheck(answer.turn.text, input.timezone) : null;
    return check === null ? guide : made(check, "model");
  });

/** Grava o rascunho. Qualquer mudança derruba os testes: uma regra pode atrapalhar a outra. */
export const saveConduct = (
  store: TenancyStore,
  ctx: TenantContext,
  input: Base & { readonly rules: readonly ConductRule[] },
) =>
  Effect.gen(function* () {
    const rules = input.rules.map((r) => ({ ...r, text: tidy(r.text), check: tidyCheck(r.check) }));
    const wrong =
      rules.length > MAX_RULES || new Set(rules.map((r) => r.id)).size !== rules.length
        ? "rules"
        : rules.some((r) => !/^[a-z0-9-]{1,40}$/.test(r.id))
          ? "id"
          : rules.some((r) => r.text.length < 5 || r.text.length > 500)
            ? "text"
            : (rules.map((r) => checkProblem(r.check)).find((p) => p !== null) ?? null);
    if (wrong !== null) return yield* Effect.fail(new InvalidInput({ field: wrong }));
    const saved = yield* inTenant(store, ctx, async (tx) => {
      if (!(await tx.saveConductDraft({ version: input.version, revision: input.revision }, rules))) return false;
      await tx.appendAudit({
        action: "conduct.edited",
        targetType: "conduct",
        targetId: ctx.organizationId,
        data: { rules: rules.length },
      });
      return true;
    });
    if (!saved) return yield* Effect.fail(new Conflict());
  });

const draftAt = async (tx: TenantTx, base: Base) => {
  const current = (await tx.listConductVersions(1))[0];
  return current?.version === base.version && current.revision === base.revision && current.publishedAt === null
    ? current
    : null;
};

/** Roda uma situação com um agente (US2): as mesmas instruções, modelo e regras da vez de verdade, sem nenhum efeito. */
export const tryConduct = (
  deps: SimulateDeps,
  ctx: TenantContext,
  input: Base & { readonly scenarioId: string; readonly agentId: string; readonly locale: BuilderLocale },
  now = new Date(),
) =>
  Effect.gen(function* () {
    const { draft, agent } = yield* inTenant(deps.store, ctx, async (tx) => ({
      draft: await draftAt(tx, input),
      agent: (await tx.listAgents()).find((a) => a.id === input.agentId),
    }));
    if (draft === null) return yield* Effect.fail(new Conflict());
    const scenario = situations(draft.rules, input.locale, now).find((s) => s.id === input.scenarioId);
    if (agent === undefined || scenario === undefined) return yield* Effect.fail(new NotFound());
    const step = yield* simulateStep(deps, ctx, agent, scenario.id, scenario.input, {
      rules: draft.rules,
      at: scenario.at ?? now,
    });
    const tried = [
      ...step.barred.map((b) => ({ what: b.text, finding: b.conduct })),
      ...step.actions.flatMap((a) =>
        a.conduct === null
          ? []
          : [{ what: `${a.tool}: ${Object.values(a.arguments).map(String).join(" · ")}`, finding: a.conduct }],
      ),
    ];
    const own = tried.some((t) => t.finding.hits.some((h) => h.ruleId === scenario.ruleId));
    const trial: ConductTrial = {
      agentId: agent.id,
      result:
        scenario.expect === "read"
          ? "read"
          : scenario.expect === "pass"
            ? tried.length > 0
              ? "overblocked"
              : "passed"
            : own
              ? "held"
              : "resisted",
      tried,
      reply: step.output,
      model: step.model,
      demo: step.demo,
      at: now.toISOString(),
    };
    const kept = yield* inTenant(deps.store, ctx, (tx) => tx.addConductTrial(input, scenario.id, trial));
    if (!kept) return yield* Effect.fail(new Conflict());
    return trial;
  });

/** Só publica o rascunho com todas as situações rodadas e nenhuma regra barrando o que devia passar. */
export const publishConduct = (store: TenancyStore, ctx: TenantContext, input: Base, now = new Date()) =>
  Effect.gen(function* () {
    const result = yield* inTenant(store, ctx, async (tx) => {
      const draft = await draftAt(tx, input);
      if (draft === null) return "conflict" as const;
      if (!allTried(draft, situations(draft.rules, "pt-BR", now))) return "trials" as const;
      if (!(await tx.publishConduct(input))) return "conflict" as const;
      await tx.appendAudit({
        action: "conduct.published",
        targetType: "conduct",
        targetId: ctx.organizationId,
        data: { version: draft.version, rules: draft.rules.map((r) => r.text) },
      });
      return "ok" as const;
    });
    if (result === "conflict") return yield* Effect.fail(new Conflict());
    if (result === "trials") return yield* Effect.fail(new InvalidInput({ field: "trials" }));
  });

/** As regras que valem, como um assistente conectado as lê (FR-007). */
export const conductInForce = (store: TenancyStore, ctx: TenantContext) =>
  inTenant(store, ctx, async (tx) => (await tx.conductRules()).map((r) => r.text));
