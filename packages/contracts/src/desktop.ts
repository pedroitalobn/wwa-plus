import { z } from "zod";

/** Informações do host que a interface pode ler pela ponte (data-model.md DesktopBridge). */
export const runtimeInfo = z.object({
  platform: z.enum(["darwin", "win32", "linux"]),
  appVersion: z.string().min(1),
  locale: z.string().min(1),
});
export type RuntimeInfo = z.infer<typeof runtimeInfo>;

/** Única superfície do host exposta à interface (`window.wwa`), via `contextBridge` no preload. */
export interface DesktopBridge {
  getRuntimeInfo(): Promise<RuntimeInfo>;
}

/** Canais de IPC entre a ponte e o host. A interface nunca usa IPC direto. */
export const desktopChannels = { getRuntimeInfo: "wwa:getRuntimeInfo" } as const;
