/**
 * Quem abre `/authorize` ou `/pair` sem sessão entra primeiro e depois volta para o pedido, por qualquer forma de entrada (senha, link no
 * e-mail em outra aba, Google). O pedido vale 10 minutos, então o caminho guardado também. Só estes dois caminhos são aceitos.
 */
const KEY = "wwa.return";
const TTL_MS = 10 * 60_000;
const ALLOWED = /^\/(authorize|pair)(\?|$)/;

export const needsReturn = (path: string) => ALLOWED.test(path);

export function rememberReturn(path: string): void {
  if (!needsReturn(path)) return;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ path, until: Date.now() + TTL_MS }));
  } catch {
    // armazenamento bloqueado: a pessoa abre o link do app de novo depois de entrar
  }
}

export function pendingReturn(): string | null {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null") as { path?: unknown; until?: unknown };
    return typeof saved?.path === "string" && Number(saved.until) > Date.now() && needsReturn(saved.path)
      ? saved.path
      : null;
  } catch {
    return null;
  }
}

export function clearReturn(): void {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // nada guardado
  }
}
