import { createWwaClient } from "@wwa/sdk";

/** A SPA fala com a API pela mesma origem (o Vite repassa `/rpc` para a API no desenvolvimento). */
export const api = createWwaClient({ baseUrl: globalThis.location.origin });
