import { describe, expect, it } from "vitest";
import { isPermission, PERMISSIONS, SYSTEM_ROLES, systemRoleOf, systemRoleRef } from "./catalog.ts";
import { can, effectivePermissions, type Grants } from "./evaluate.ts";

const base: Grants = { isMember: true, isOwner: false, assignments: [], customRoles: {} };
const WS_A = "00000000-0000-4000-8000-00000000a101";
const WS_B = "00000000-0000-4000-8000-00000000a102";
const LER_AUDITORIA = "00000000-0000-4000-8000-0000000000c1";

describe("catálogo", () => {
  it("roles de sistema só usam permissões do catálogo e dona tem todas", () => {
    for (const perms of Object.values(SYSTEM_ROLES)) for (const p of perms) expect(isPermission(p)).toBe(true);
    expect([...SYSTEM_ROLES.owner].sort()).toEqual([...PERMISSIONS].sort());
  });
  it("referências de role de sistema", () => {
    expect(systemRoleOf(systemRoleRef("analyst"))).toBe("analyst");
    expect(systemRoleOf("system:inventado")).toBeNull();
    expect(systemRoleOf(LER_AUDITORIA)).toBeNull();
  });
});

describe("effectivePermissions", () => {
  it("não membro não tem nada; dona tem tudo", () => {
    expect(effectivePermissions({ ...base, isMember: false, isOwner: true }, {}).size).toBe(0);
    expect(can({ ...base, isOwner: true }, "access.manage")).toBe(true);
  });
  it("membro sem atribuição recebe Operador", () => {
    expect(can(base, "notes.write", { workspaceId: WS_A })).toBe(true);
    expect(can(base, "audit.read", { workspaceId: WS_A })).toBe(false);
    expect(can(base, "access.manage")).toBe(false);
  });
  it("Supervisor no workspace A: auditoria só em A, Operador também só em A", () => {
    const supervisor: Grants = {
      ...base,
      customRoles: { [LER_AUDITORIA]: ["audit.read"] },
      assignments: [{ scope: { type: "workspace", workspaceId: WS_A }, roles: ["system:operator", LER_AUDITORIA] }],
    };
    expect(can(supervisor, "audit.read", { workspaceId: WS_A })).toBe(true);
    expect(can(supervisor, "audit.read", { workspaceId: WS_B })).toBe(false);
    expect(can(supervisor, "notes.write", { workspaceId: WS_B })).toBe(false);
  });
  it("atribuição na organização vale em todos os workspaces e em ações da organização", () => {
    const admin: Grants = { ...base, assignments: [{ scope: { type: "organization" }, roles: ["system:admin"] }] };
    expect(can(admin, "audit.read", { workspaceId: WS_B })).toBe(true);
    expect(can(admin, "access.manage")).toBe(true);
  });
  it("role customizado apagado não concede nada", () => {
    const g: Grants = { ...base, assignments: [{ scope: { type: "organization" }, roles: [LER_AUDITORIA] }] };
    expect(effectivePermissions(g, { workspaceId: WS_A }).size).toBe(0);
  });
});
