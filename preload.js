const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Gemini
  getGeminiStatus: () => ipcRenderer.invoke('get-gemini-status'),
  setGeminiKey: (key) => ipcRenderer.invoke('set-gemini-key', key),
  removeGeminiKey: () => ipcRenderer.invoke('remove-gemini-key'),

  // Windows permissions
  getWindowsPermissions: () => ipcRenderer.invoke('get-windows-permissions'),

  // Window controls
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),

  // Platform info
  platform: process.platform,
});
