const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("voxelium", Object.freeze({
  appName: "Voxelium",
  appVersion: "0.1.0",
  game: Object.freeze({ path: () => ipcRenderer.invoke("game:path"), choose: () => ipcRenderer.invoke("game:choose"), launch: () => ipcRenderer.invoke("game:launch") }),
  auth: Object.freeze({
    begin: () => ipcRenderer.invoke("auth:begin"),
    finish: () => ipcRenderer.invoke("auth:finish"),
    session: () => ipcRenderer.invoke("auth:session"),
    logout: () => ipcRenderer.invoke("auth:logout"),
    cancel: () => ipcRenderer.invoke("auth:cancel")
  })
}));
