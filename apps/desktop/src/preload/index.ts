import { type DesktopBridge, desktopChannels } from "@wwa/contracts";
import { contextBridge, ipcRenderer } from "electron";

/** Ponte: expõe à interface só o que está no contrato `DesktopBridge`; nunca o `ipcRenderer` nem módulos do Node. */
const bridge: DesktopBridge = {
  getRuntimeInfo: () => ipcRenderer.invoke(desktopChannels.getRuntimeInfo),
};

contextBridge.exposeInMainWorld("wwa", bridge);
