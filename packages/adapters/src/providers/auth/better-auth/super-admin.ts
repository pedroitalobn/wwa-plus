import { hashPassword, verifyPassword } from "better-auth/crypto";
import pg from "pg";

/**
 * Super admin da plataforma definido pelo ambiente (spec 008): a cada deploy, as migrações garantem que a pessoa de `WWA_SUPER_ADMIN_EMAIL`
 * existe com o e-mail confirmado, a senha de `WWA_SUPER_ADMIN_PASSWORD` (com o hash do próprio Better Auth, para o login aceitar) e o papel
 * `super_admin` no staff. Trocar a senha no ambiente troca no próximo deploy e encerra as sessões abertas. Com `WWA_SUPER_ADMIN_USERNAME`,
 * o nome de usuário também vem do ambiente (spec 164). Roda com o papel dono das tabelas; nunca registra a senha.
 */
export interface SuperAdmin {
  readonly email: string;
  readonly name: string;
  readonly password: string;
  /** Nome de usuário para entrar (spec 164); sem ele, fica o gerado no cadastro. */
  readonly username?: string | undefined;
}

export type SuperAdminOutcome = "created" | "password_rotated" | "unchanged";

export async function ensureSuperAdmin(ownerConnectionString: string, input: SuperAdmin): Promise<SuperAdminOutcome> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim() || "Super admin";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("WWA_SUPER_ADMIN_EMAIL inválido");
  if (input.password.length < 12 || input.password.length > 128)
    throw new Error("WWA_SUPER_ADMIN_PASSWORD precisa ter entre 12 e 128 caracteres");
  const username = input.username?.trim().toLowerCase() ?? "";
  if (username !== "" && !/^[a-z0-9_.]{3,30}$/.test(username))
    throw new Error("WWA_SUPER_ADMIN_USERNAME precisa ter de 3 a 30 caracteres: letras, números, _ e ponto");
  const client = new pg.Client({ connectionString: ownerConnectionString });
  await client.connect();
  try {
    await client.query("begin");
    const user = (
      await client.query<{ id: string }>(
        `insert into users (email, name, email_verified) values ($1, $2, true)
         on conflict (email) do update set name = excluded.name, email_verified = true, updated_at = now()
         returning id`,
        [email, name.slice(0, 120)],
      )
    ).rows[0];
    if (user === undefined) throw new Error("super admin sem id");
    if (username !== "") {
      const taken = await client.query("select 1 from users where username = $1 and id <> $2", [username, user.id]);
      if ((taken.rowCount ?? 0) > 0) throw new Error("WWA_SUPER_ADMIN_USERNAME já é o nome de usuário de outra pessoa");
      await client.query(
        "update users set username = $2, display_username = $2, updated_at = now() where id = $1 and username <> $2",
        [user.id, username],
      );
    }
    const account = (
      await client.query<{ id: string; password: string | null }>(
        "select id, password from accounts where user_id = $1 and provider_id = 'credential'",
        [user.id],
      )
    ).rows[0];
    let outcome: SuperAdminOutcome = "unchanged";
    if (account === undefined) {
      await client.query(
        `insert into accounts (user_id, account_id, provider_id, password) values ($1, $2, 'credential', $3)`,
        [user.id, user.id, await hashPassword(input.password)],
      );
      outcome = "created";
    } else if (
      account.password === null ||
      !(await verifyPassword({ hash: account.password, password: input.password }))
    ) {
      await client.query("update accounts set password = $2, updated_at = now() where id = $1", [
        account.id,
        await hashPassword(input.password),
      ]);
      // Senha nova: quem estava logado com a antiga sai.
      await client.query("delete from sessions where user_id = $1", [user.id]);
      outcome = "password_rotated";
    }
    const staff = await client.query(
      `insert into staff_members (user_id, role) values ($1, 'super_admin')
       on conflict (user_id) do update set role = 'super_admin' where staff_members.role <> 'super_admin'`,
      [user.id],
    );
    if (outcome !== "unchanged" || (staff.rowCount ?? 0) > 0)
      await client.query(
        `insert into staff_audit_log (actor_id, action, target_type, target_id, reason)
         values ($1, 'staff.super_admin_ensured', 'user', $1, $2)`,
        [user.id, outcome === "unchanged" ? "papel garantido pelo ambiente" : `pelo ambiente: ${outcome}`],
      );
    await client.query("commit");
    return outcome;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}
