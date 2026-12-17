const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("voxelium", Object.freeze({
  appName: "Voxelium",
  appVersion: "0.1.0"
}));
