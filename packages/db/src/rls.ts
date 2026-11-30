export interface RlsFinding {
  readonly table: string;
  readonly problem: string;
  readonly fix: string;
}

interface TableDef {
  readonly name: string;
  readonly body: string;
}

const TENANT_PREDICATES = [
  "wwa_ctx_uuid('organization_id')",
  "wwa_ctx_uuid('workspace_id')",
  "wwa_ctx_env()",
  "wwa_is_member(organization_id)",
];

function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Corpo de `create table nome ( ... )`, respeitando parênteses aninhados. */
function tables(sql: string): TableDef[] {
  const found: TableDef[] = [];
  const re = /create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z_][a-z0-9_]*)\s*\(/gi;
  for (const match of sql.matchAll(re)) {
    let depth = 1;
    let i = (match.index ?? 0) + match[0].length;
    const start = i;
    while (i < sql.length && depth > 0) {
      if (sql[i] === "(") depth += 1;
      else if (sql[i] === ")") depth -= 1;
      i += 1;
    }
    found.push({ name: (match[1] ?? "").toLowerCase(), body: sql.slice(start, i - 1).toLowerCase() });
  }
  return found;
}

const hasColumn = (body: string, column: string) => new RegExp(`(^|[,(\\s])${column}\\s+[a-z]`, "m").test(body);

/** Políticas `create policy … on tabela … ;` (texto até o ponto e vírgula). */
function policies(sql: string, table: string): string[] {
  const re = new RegExp(`create\\s+policy\\s+\\w+\\s+on\\s+${table}\\b[\\s\\S]*?;`, "gi");
  return [...sql.matchAll(re)].map((m) => m[0].toLowerCase().replace(/\s+/g, " "));
}

/**
 * Verificação estática das migrações (contracts/database.md): toda tabela com `organization_id` tem RLS ligado com `FORCE` e
 * política; toda tabela de negócio (com `workspace_id`) tem ambiente, FK composta para `workspaces` e política com o contexto completo.
 */
export function checkMigrationsRls(allSql: string): RlsFinding[] {
  const sql = stripComments(allSql);
  const lower = sql.toLowerCase();
  const findings: RlsFinding[] = [];
  for (const { name, body } of tables(sql)) {
    if (!hasColumn(body, "organization_id")) continue;
    const add = (problem: string, fix: string) => findings.push({ table: name, problem, fix });
    if (!new RegExp(`alter\\s+table\\s+${name}\\s+enable\\s+row\\s+level\\s+security`).test(lower)) {
      add("RLS desligado", `alter table ${name} enable row level security;`);
    }
    if (!new RegExp(`alter\\s+table\\s+${name}\\s+force\\s+row\\s+level\\s+security`).test(lower)) {
      add("sem FORCE (o dono ignoraria o RLS)", `alter table ${name} force row level security;`);
    }
    const tablePolicies = policies(sql, name);
    if (tablePolicies.length === 0) {
      add("sem política", `create policy ${name}_tenant on ${name} for all using (...) with check (...); (veja notes)`);
      continue;
    }
    if (!hasColumn(body, "workspace_id")) continue;
    if (!hasColumn(body, "environment"))
      add("tabela de negócio sem environment", "adicione environment environment not null");
    if (
      !/references\s+workspaces\s*\(\s*id\s*,\s*organization_id\s*,\s*enterprise_id\s*,\s*partner_id\s*\)/.test(body)
    ) {
      add(
        "sem FK composta para workspaces",
        "foreign key (workspace_id, organization_id, enterprise_id, partner_id) references workspaces (id, organization_id, enterprise_id, partner_id)",
      );
    }
    const joined = tablePolicies.join(" ");
    const missing = TENANT_PREDICATES.filter((p) => !joined.includes(p));
    if (missing.length > 0)
      add(`política sem ${missing.join(", ")}`, "copie o using/with check da política notes_tenant");
    if (!joined.includes("with check")) add("política sem with check", "inclua with check igual ao using");
  }
  return findings;
}
