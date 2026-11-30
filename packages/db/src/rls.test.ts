import { describe, expect, it } from "vitest";
import { loadMigrations } from "./files.ts";
import { checkMigrationsRls } from "./rls.ts";

const notes = `
create table notes (
  id uuid primary key,
  partner_id uuid not null, enterprise_id uuid not null, organization_id uuid not null, workspace_id uuid not null,
  environment environment not null,
  foreign key (workspace_id, organization_id, enterprise_id, partner_id)
    references workspaces (id, organization_id, enterprise_id, partner_id)
);
alter table notes enable row level security;
alter table notes force row level security;
create policy notes_tenant on notes for all
  using (organization_id = wwa_ctx_uuid('organization_id') and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env() and wwa_is_member(organization_id))
  with check (organization_id = wwa_ctx_uuid('organization_id') and workspace_id = wwa_ctx_uuid('workspace_id')
    and environment = wwa_ctx_env() and wwa_is_member(organization_id));
`;

const problems = (sql: string) => checkMigrationsRls(sql).map((f) => `${f.table}: ${f.problem}`);

describe("checkMigrationsRls", () => {
  it("aceita a tabela de negócio modelo", () => {
    expect(problems(notes)).toEqual([]);
  });
  it("recusa tabela com organization_id sem RLS, sem FORCE e sem política", () => {
    expect(problems("create table x (id uuid, organization_id uuid not null);")).toEqual([
      "x: RLS desligado",
      "x: sem FORCE (o dono ignoraria o RLS)",
      "x: sem política",
    ]);
  });
  it("recusa tabela de negócio sem FORCE", () => {
    expect(problems(notes.replace("alter table notes force row level security;", ""))).toEqual([
      "notes: sem FORCE (o dono ignoraria o RLS)",
    ]);
  });
  it("recusa política sem o ambiente ou sem a membresia", () => {
    const sql = notes.replaceAll("and environment = wwa_ctx_env() and wwa_is_member(organization_id)", "");
    expect(problems(sql)).toEqual(["notes: política sem wwa_ctx_env(), wwa_is_member(organization_id)"]);
  });
  it("recusa tabela de negócio sem FK composta", () => {
    const sql = notes.replace(/foreign key[\s\S]*?references workspaces[^\n]*\n/, "");
    expect(problems(sql)).toContain("notes: sem FK composta para workspaces");
  });
  it("ignora tabelas sem organization_id e comentários", () => {
    expect(problems("-- create table y (organization_id uuid);\ncreate table users (id uuid, email text);")).toEqual(
      [],
    );
  });
  it("as migrações do repositório passam", () => {
    const all = loadMigrations()
      .map((m) => m.sql)
      .join("\n");
    expect(checkMigrationsRls(all)).toEqual([]);
  });
  it("as migrações têm nomes e números em ordem, sem buracos", () => {
    const versions = loadMigrations().map((m) => Number(m.version));
    expect(versions).toEqual(versions.map((_, i) => i + 1));
  });
});
