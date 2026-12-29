const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('app', {
  send: (type, data) => ipcRenderer.send('app', type, data),
  on: f => { ipcRenderer.on('app', (_, type, data) => f(type, data)); ipcRenderer.send('app', 'hello'); },
  path: file => webUtils.getPathForFile(file),
});
