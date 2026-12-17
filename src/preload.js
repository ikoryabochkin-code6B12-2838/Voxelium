const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("voxelium", Object.freeze({
  appName: "Voxelium",
  appVersion: "0.1.0",
  auth: Object.freeze({
    begin: () => ipcRenderer.invoke("auth:begin"),
    finish: () => ipcRenderer.invoke("auth:finish"),
    session: () => ipcRenderer.invoke("auth:session"),
    logout: () => ipcRenderer.invoke("auth:logout"),
    cancel: () => ipcRenderer.invoke("auth:cancel")
  })
}));
