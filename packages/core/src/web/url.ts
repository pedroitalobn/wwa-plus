/** Motivo da recusa de uma URL antes de chamar o worker (o worker confere de novo depois de resolver o DNS). */
export type UrlProblem = "invalid" | "internal";

const MAX_URL = 2048;
const INTERNAL_NAMES = /(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/i;

export function internalIpv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a = 0, b = 0] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

export function internalIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!h.includes(":")) return false;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
  if (mapped?.[1] !== undefined) return internalIpv4(mapped[1]);
  return h === "::" || h === "::1" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith("ff");
}

/** Validação da forma e de endereços internos literais (FR-003). `null` = pode seguir para o worker. */
export function urlProblem(raw: string): UrlProblem | null {
  if (raw.length === 0 || raw.length > MAX_URL) return "invalid";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "invalid";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "invalid";
  if (url.username !== "" || url.password !== "") return "invalid";
  const host = url.hostname;
  if (host === "") return "invalid";
  if (INTERNAL_NAMES.test(host) || internalIpv4(host) || internalIpv6(host)) return "internal";
  return null;
}

const HOST = /^[A-Za-z0-9.-]{1,253}$/;
const IPV6_HOST = /^\[[0-9A-Fa-f:]{2,45}\]$/;

export const isValidProxyHost = (host: string) => HOST.test(host) || IPV6_HOST.test(host);
