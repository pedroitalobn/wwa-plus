import { Effect } from "effect";
import { Unavailable } from "../tenancy/errors.ts";
import type { TenancyStore, TenantContext } from "../tenancy/types.ts";
import { projectLiveTeam } from "./project.ts";

export const LIVE_WINDOW_MINUTES = 15;

/**
 * Time ao vivo (spec 125). Quem chama já passou por `agents.run` (visão completa) ou `live.tv` (modo TV, `redact`: só números e estados).
 */
export const liveTeam = (store: TenancyStore, ctx: TenantContext, options: { redact: boolean }) =>
  Effect.tryPromise({
    try: () =>
      store.inTenant(ctx, async (tx) => {
        const now = new Date();
        const since = new Date(now.getTime() - LIVE_WINDOW_MINUTES * 60_000);
        const [agents, runs, approvals, people] = await Promise.all([
          tx.listAgents(),
          tx.listLiveRuns(since),
          tx.listApprovals(),
          tx.listPersonNames(),
        ]);
        return projectLiveTeam({
          agents,
          runs,
          approvals,
          people,
          now,
          windowMinutes: LIVE_WINDOW_MINUTES,
          redact: options.redact,
        });
      }),
    catch: (cause) => new Unavailable({ cause }),
  });
