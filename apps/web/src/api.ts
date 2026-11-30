import { createWwaClient } from "@wwa/sdk";
import { getSelection } from "./selection.ts";

/** A SPA fala com a API pela mesma origem (o Vite repassa `/rpc` para a API no desenvolvimento). */
export const api = createWwaClient({ baseUrl: globalThis.location.origin, selection: getSelection });
