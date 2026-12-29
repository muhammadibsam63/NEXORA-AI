// Secure bridge: only two read-only calls are exposed to the renderer.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("nexoraDesktop", {
  version: () => ipcRenderer.invoke("nexora:version"),
  platform: () => ipcRenderer.invoke("nexora:platform"),
});
