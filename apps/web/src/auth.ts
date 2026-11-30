import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createAuthClient } from "@wwa/sdk";

/** Cliente de auth da SPA (mesma origem; o Vite repassa `/api/auth` para a API no desenvolvimento). */
export const auth = createAuthClient({ baseUrl: globalThis.location.origin });

export const SESSION_KEY = ["auth", "session"] as const;

/** Sessão atual (`null` sem login). */
export function useSession() {
  return useQuery({ queryKey: SESSION_KEY, queryFn: () => auth.session(), retry: false, staleTime: 30_000 });
}

/** Depois de entrar ou sair: recarrega a sessão e tudo que dependia da identidade. */
export function useRefreshIdentity() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
