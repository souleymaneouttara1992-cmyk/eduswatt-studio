const { contextBridge, ipcRenderer } = require('electron');

// Strict minimal surface exposed to the renderer process
contextBridge.exposeInMainWorld('eduswattDesktop', {
  isDesktop: true,
  openOutputsFolder: () => ipcRenderer.invoke('eduswatt:open-outputs-folder'),
  getAppInfo: () => ipcRenderer.invoke('eduswatt:get-app-info'),
});
