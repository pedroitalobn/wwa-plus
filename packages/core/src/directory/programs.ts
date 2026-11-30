import { Effect } from "effect";
import type { Permission } from "../authz/catalog.ts";
import { authorize } from "../authz/programs.ts";
import type { AccessStore } from "../authz/types.ts";
import { AccessNameTaken } from "../authz/types.ts";
import { InvalidInput, NotFound, Unavailable } from "../tenancy/errors.ts";
import type { Identity } from "../tenancy/types.ts";
import { Conflict } from "../web/errors.ts";
import type { DirectoryStore, DirectoryTx, VisibilityRule } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | null | undefined): v is string => typeof v === "string" && UUID.test(v);
const okId = (v: string | null | undefined) => v === null || v === undefined || isUuid(v);

type Store = AccessStore & DirectoryStore;

const inDir = <A>(store: Store, identity: Identity, organizationId: string, work: (tx: DirectoryTx) => Promise<A>) =>
  Effect.gen(function* () {
    const result = yield* Effect.tryPromise({
      try: () => store.inDirectory(identity.userId, organizationId, work),
      catch: (cause): Conflict | Unavailable =>
        cause instanceof AccessNameTaken ? new Conflict() : new Unavailable({ cause }),
    });
    if (result === null) return yield* Effect.fail(new NotFound());
    return result;
  });

/** Exige a permissão na organização e roda o programa (sem workspace: o diretório é da organização). */
const guarded = <A, E>(
  store: Store,
  identity: Identity,
  organizationId: string,
  permission: Permission,
  run: () => Effect.Effect<A, E>,
) => Effect.flatMap(authorize(store, identity, permission, { organizationId }), run);

const validName = (name: string) => {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= 80 ? trimmed : null;
};

/** Diretório da organização (pessoas e agentes, departamentos, times e participações): `members.read`. */
export const getDirectory = (store: Store, identity: Identity, organizationId: string) =>
  guarded(store, identity, organizationId, "members.read", () =>
    inDir(store, identity, organizationId, (tx) => tx.read()),
  );

export const createDepartment = (
  store: Store,
  identity: Identity,
  organizationId: string,
  input: { name: string; parentId: string | null },
) =>
  guarded(store, identity, organizationId, "teams.manage", () =>
    Effect.gen(function* () {
      const name = validName(input.name);
      if (name === null) return yield* Effect.fail(new InvalidInput({ field: "name" }));
      if (!okId(input.parentId)) return yield* Effect.fail(new NotFound());
      const created = yield* inDir(store, identity, organizationId, async (tx) => {
        const d = await tx.createDepartment({ name, parentId: input.parentId });
        if (typeof d !== "string") {
          await tx.appendAudit({
            action: "directory.department_created",
            targetType: "department",
            targetId: d.id,
            data: { parentId: d.parentId },
          });
        }
        return d;
      });
      if (created === "not_found") return yield* Effect.fail(new NotFound());
      return created;
    }),
  );

export const updateDepartment = (
  store: Store,
  identity: Identity,
  organizationId: string,
  input: { id: string; parentId?: string | null; leadMemberId?: string | null },
) =>
  guarded(store, identity, organizationId, "teams.manage", () =>
    Effect.gen(function* () {
      if (!isUuid(input.id) || !okId(input.parentId) || !okId(input.leadMemberId)) {
        return yield* Effect.fail(new NotFound());
      }
      if (input.parentId === input.id) return yield* Effect.fail(new InvalidInput({ field: "parentId" }));
      const outcome = yield* inDir(store, identity, organizationId, async (tx) => {
        const d = await tx.updateDepartment(input);
        if (typeof d !== "string") {
          await tx.appendAudit({
            action: "directory.department_updated",
            targetType: "department",
            targetId: d.id,
            data: {
              ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
              ...(input.leadMemberId === undefined ? {} : { leadMemberId: input.leadMemberId }),
            },
          });
        }
        return d;
      });
      if (outcome === "not_found") return yield* Effect.fail(new NotFound());
      if (outcome === "cycle") return yield* Effect.fail(new InvalidInput({ field: "parentId" }));
      if (outcome === "not_person") return yield* Effect.fail(new InvalidInput({ field: "leadMemberId" }));
      return outcome;
    }),
  );

export const deleteDepartment = (store: Store, identity: Identity, organizationId: string, id: string) =>
  guarded(store, identity, organizationId, "teams.manage", () =>
    Effect.gen(function* () {
      if (!isUuid(id)) return yield* Effect.fail(new NotFound());
      const outcome = yield* inDir(store, identity, organizationId, async (tx) => {
        const r = await tx.deleteDepartment(id);
        if (r === "ok") {
          await tx.appendAudit({ action: "directory.department_deleted", targetType: "department", targetId: id });
        }
        return r;
      });
      if (outcome === "not_found") return yield* Effect.fail(new NotFound());
      if (outcome === "in_use") return yield* Effect.fail(new Conflict());
      return { id };
    }),
  );

export const createTeam = (
  store: Store,
  identity: Identity,
  organizationId: string,
  input: { name: string; departmentId: string },
) =>
  guarded(store, identity, organizationId, "teams.manage", () =>
    Effect.gen(function* () {
      const name = validName(input.name);
      if (name === null) return yield* Effect.fail(new InvalidInput({ field: "name" }));
      if (!isUuid(input.departmentId)) return yield* Effect.fail(new NotFound());
      const created = yield* inDir(store, identity, organizationId, async (tx) => {
        const t = await tx.createTeam({ name, departmentId: input.departmentId });
        if (typeof t !== "string") {
          await tx.appendAudit({
            action: "directory.team_created",
            targetType: "team",
            targetId: t.id,
            data: { departmentId: t.departmentId },
          });
        }
        return t;
      });
      if (created === "not_found") return yield* Effect.fail(new NotFound());
      return created;
    }),
  );

export const deleteTeam = (store: Store, identity: Identity, organizationId: string, id: string) =>
  guarded(store, identity, organizationId, "teams.manage", () =>
    Effect.gen(function* () {
      if (!isUuid(id)) return yield* Effect.fail(new NotFound());
      const removed = yield* inDir(store, identity, organizationId, async (tx) => {
        const ok = await tx.deleteTeam(id);
        if (ok) await tx.appendAudit({ action: "directory.team_deleted", targetType: "team", targetId: id });
        return ok;
      });
      if (!removed) return yield* Effect.fail(new NotFound());
      return { id };
    }),
  );

export const addToTeam = (
  store: Store,
  identity: Identity,
  organizationId: string,
  input: { teamId: string; memberId: string; role: "member" | "lead" },
) =>
  guarded(store, identity, organizationId, "teams.manage", () =>
    Effect.gen(function* () {
      if (!isUuid(input.teamId) || !isUuid(input.memberId)) return yield* Effect.fail(new NotFound());
      const outcome = yield* inDir(store, identity, organizationId, async (tx) => {
        const m = await tx.addToTeam(input);
        if (typeof m !== "string") {
          await tx.appendAudit({
            action: "directory.team_member_added",
            targetType: "team",
            targetId: input.teamId,
            data: { memberId: input.memberId, role: input.role },
          });
        }
        return m;
      });
      if (outcome === "not_found") return yield* Effect.fail(new NotFound());
      if (outcome === "not_person") return yield* Effect.fail(new InvalidInput({ field: "role" }));
      return outcome;
    }),
  );

export const removeFromTeam = (store: Store, identity: Identity, organizationId: string, id: string) =>
  guarded(store, identity, organizationId, "teams.manage", () =>
    Effect.gen(function* () {
      if (!isUuid(id)) return yield* Effect.fail(new NotFound());
      const removed = yield* inDir(store, identity, organizationId, async (tx) => {
        const ok = await tx.removeFromTeam(id);
        if (ok) {
          await tx.appendAudit({ action: "directory.team_member_removed", targetType: "membership", targetId: id });
        }
        return ok;
      });
      if (!removed) return yield* Effect.fail(new NotFound());
      return { id };
    }),
  );

/** Régua da organização: só quem gere acessos muda (`access.manage`). */
export const setVisibilityRule = (store: Store, identity: Identity, organizationId: string, rule: VisibilityRule) =>
  guarded(store, identity, organizationId, "access.manage", () =>
    inDir(store, identity, organizationId, async (tx) => {
      await tx.setVisibilityRule(rule);
      await tx.appendAudit({
        action: "organization.visibility_rule_changed",
        targetType: "organization",
        targetId: organizationId,
        data: { rule },
      });
      return { organizationId, visibilityRule: rule };
    }),
  );
