const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("downloader", {
  chooseFolder: () => ipcRenderer.invoke("choose-folder"),
  getFolder: () => ipcRenderer.invoke("get-folder"),
  openFolder: () => ipcRenderer.invoke("open-folder"),
  start: (item) => ipcRenderer.invoke("start-download", item),
  pause: (id) => ipcRenderer.invoke("pause-download", id),
  cancel: (id) => ipcRenderer.invoke("cancel-download", id),
  onProgress: (fn) => ipcRenderer.on("download-progress", (_e, data) => fn(data)),
  onComplete: (fn) => ipcRenderer.on("download-complete", (_e, data) => fn(data)),
  onPaused: (fn) => ipcRenderer.on("download-paused", (_e, data) => fn(data)),
  onCancelled: (fn) => ipcRenderer.on("download-cancelled", (_e, data) => fn(data)),
  onError: (fn) => ipcRenderer.on("download-error", (_e, data) => fn(data))
});