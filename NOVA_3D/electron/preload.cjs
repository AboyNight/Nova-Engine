const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('novaDesktop', {
  isDesktop: async () => ipcRenderer.invoke('nova:is-desktop'),
  saveFile: (opts) => ipcRenderer.invoke('nova:save-file', opts),
  openFile: (opts) => ipcRenderer.invoke('nova:open-file', opts),
  readText: (p) => ipcRenderer.invoke('nova:read-text', p),
  autosaveWrite: (data) => ipcRenderer.invoke('nova:autosave-write', data),
  autosaveRead: () => ipcRenderer.invoke('nova:autosave-read'),
  autosaveClear: () => ipcRenderer.invoke('nova:autosave-clear'),
  setTitle: (t) => ipcRenderer.invoke('nova:set-title', t)
});
