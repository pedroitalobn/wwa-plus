/**
 * Catálogo fechado de permissões da plataforma (`recurso.ação`, spec 004, FR-001). Nome e descrição na interface vêm dos catálogos de
 * i18n (`permissao.<chave>`). Permissão nova entra aqui, nos roles de sistema que devem tê-la e na rota que a exige.
 */
export const PERMISSIONS = [
  "notes.read",
  "notes.write",
  "audit.read",
  "web.scrape",
  "proxies.manage",
  "members.read",
  "access.manage",
  "organization.security",
  "teams.manage",
  "visibility.all",
  "billing.manage",
  "api_keys.manage",
  "agents.manage",
  "agents.run",
  "live.tv",
  "conduct.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const isPermission = (value: string): value is Permission => (PERMISSIONS as readonly string[]).includes(value);

/** Roles de sistema: existem em toda organização e não mudam (FR-002). */
export const SYSTEM_ROLES = {
  owner: [...PERMISSIONS],
  admin: [...PERMISSIONS],
  builder: [
    "notes.read",
    "notes.write",
    "audit.read",
    "web.scrape",
    "proxies.manage",
    "members.read",
    "api_keys.manage",
  ],
  operator: ["notes.read", "notes.write", "web.scrape", "agents.run"],
  analyst: ["notes.read", "audit.read", "members.read", "live.tv"],
  viewer: ["notes.read"],
  billing: ["members.read", "billing.manage"],
} as const satisfies Record<string, readonly Permission[]>;

export type SystemRoleKey = keyof typeof SYSTEM_ROLES;

export const SYSTEM_ROLE_KEYS = Object.keys(SYSTEM_ROLES) as SystemRoleKey[];

/** Quem é membro e não tem atribuição recebe este role (mantém o comportamento da spec 002). */
export const DEFAULT_MEMBER_ROLE: SystemRoleKey = "operator";

/** Referência a um role: de sistema (`system:operator`) ou customizado (UUID). */
export type RoleRef = `system:${SystemRoleKey}` | string;

export const systemRoleRef = (key: SystemRoleKey): RoleRef => `system:${key}`;

export function systemRoleOf(ref: RoleRef): SystemRoleKey | null {
  if (!ref.startsWith("system:")) return null;
  const key = ref.slice("system:".length);
  return (SYSTEM_ROLE_KEYS as string[]).includes(key) ? (key as SystemRoleKey) : null;
}
