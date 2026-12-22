import { useSyncExternalStore } from "react";

/** Acompanha uma condição de largura da janela. */
export const useMedia = (condition: string) =>
  useSyncExternalStore(
    (listener) => {
      const query = globalThis.matchMedia(condition);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => globalThis.matchMedia(condition).matches,
  );
