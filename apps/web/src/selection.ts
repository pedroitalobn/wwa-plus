import type { TenantEnvironment } from "@wwa/sdk";
import { useSyncExternalStore } from "react";

/** Seleção atual (pessoa de dev, workspace, ambiente), lembrada no navegador. O SDK lê a cada pedido. */
export interface Selection {
  readonly devUserId?: string | undefined;
  readonly workspaceId?: string | undefined;
  readonly environment: TenantEnvironment;
}

const KEY = "wwa.selection";
const listeners = new Set<() => void>();

function load(): Selection {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Selection>) : {};
    return {
      devUserId: typeof parsed.devUserId === "string" ? parsed.devUserId : undefined,
      workspaceId: typeof parsed.workspaceId === "string" ? parsed.workspaceId : undefined,
      environment: parsed.environment === "test" ? "test" : "live",
    };
  } catch {
    return { environment: "live" };
  }
}

let current: Selection = load();

export function getSelection(): Selection {
  return current;
}

export function updateSelection(patch: Partial<Selection>): void {
  current = { ...current, ...patch };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    // armazenamento bloqueado: a seleção vale só para esta aba
  }
  for (const listener of listeners) listener();
}

export function useSelection(): Selection {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
