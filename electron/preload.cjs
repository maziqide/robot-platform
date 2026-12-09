const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  huilingCommand: command => ipcRenderer.invoke('huiling:command', command),
  huilingHeartbeat: holdToken => ipcRenderer.send('huiling:heartbeat', holdToken),
  huilingConnect: config => ipcRenderer.invoke('huiling:connect', config),
  huilingState: () => ipcRenderer.invoke('huiling:state'),
  huilingDisconnect: () => ipcRenderer.invoke('huiling:disconnect'),
  saveProject: content => ipcRenderer.invoke('project:save', content),
  openProject: () => ipcRenderer.invoke('project:open')
});
