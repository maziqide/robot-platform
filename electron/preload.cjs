const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  saveProject: content => ipcRenderer.invoke('project:save', content),
  openProject: () => ipcRenderer.invoke('project:open')
});
