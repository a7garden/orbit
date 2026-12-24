const { contextBridge, ipcRenderer } = require('electron')
if (process.isMainFrame && location.origin === 'http://127.0.0.1:47821') {
  contextBridge.exposeInMainWorld('orbitWindows', {
    language: (code) => ipcRenderer.invoke('language', code),
    folder: () => ipcRenderer.invoke('folder'),
    target: () => ipcRenderer.invoke('target'),
    update: () => ipcRenderer.invoke('update'),
    version: process.argv.find((v) => v.startsWith('--orbit-version='))?.split('=')[1],
  })
}
