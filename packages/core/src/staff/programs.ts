import { Effect } from "effect";
import { Forbidden, InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { Identity } from "../tenancy/types.ts";
import type { StaffStore } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new Unavailable({ cause }) });
const allowed = <A>(value: A | "forbidden") =>
  value === "forbidden" ? Effect.fail(new Forbidden()) : Effect.succeed(value as A);

/** Papel de staff (spec 008). Quem não é staff recebe `Forbidden` em todo o backoffice. */
export const staffMe = (store: StaffStore, identity: Identity) =>
  Effect.flatMap(
    attempt(() => store.staffRole(identity.userId)),
    (role) => (role === null ? Effect.fail(new Forbidden()) : Effect.succeed({ userId: identity.userId, role })),
  );

export const staffOrganizations = (store: StaffStore, identity: Identity, search: string) =>
  Effect.flatMap(
    attempt(() => store.staffOrganizations(identity.userId, search.trim().slice(0, 80))),
    allowed,
  );

/** Impersonação somente leitura com motivo (10 a 500 caracteres) e prazo de 5 a 60 minutos. */
export const staffImpersonate = (
  store: StaffStore,
  identity: Identity,
  input: { organizationId: string; reason: string; minutes: number },
) =>
  Effect.gen(function* () {
    const reason = input.reason.trim();
    if (reason.length < 10 || reason.length > 500) return yield* Effect.fail(new InvalidInput({ field: "reason" }));
    if (!Number.isInteger(input.minutes) || input.minutes < 5 || input.minutes > 60) {
      return yield* Effect.fail(new InvalidInput({ field: "minutes" }));
    }
    if (!UUID.test(input.organizationId)) return yield* Effect.fail(new NotFound());
    const outcome = yield* attempt(() => store.staffImpersonate(identity.userId, { ...input, reason }));
    if (outcome === "forbidden") return yield* Effect.fail(new Forbidden());
    if (outcome === "not_found") return yield* Effect.fail(new NotFound());
    return outcome;
  });

export const staffOrganizationView = (store: StaffStore, identity: Identity, organizationId: string) =>
  Effect.gen(function* () {
    if (!UUID.test(organizationId)) return yield* Effect.fail(new NotFound());
    const view = yield* attempt(() => store.staffOrganizationView(identity.userId, organizationId));
    if (view === "forbidden") return yield* Effect.fail(new Forbidden());
    return view;
  });

export const staffAudit = (store: StaffStore, identity: Identity, limit = 100) =>
  Effect.flatMap(
    attempt(() => store.staffAudit(identity.userId, limit)),
    allowed,
  );
