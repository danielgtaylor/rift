const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('riftSave', (name, data) => ipcRenderer.invoke('rift-save', name, data))

// Expose just a normalized number, never the IPC event or a generic send API.
contextBridge.exposeInMainWorld('riftTrackpad', {
  listen(callback) {
    const receive = (_event, value) => callback(value)
    ipcRenderer.on('rift-pressure', receive)
    return () => ipcRenderer.removeListener('rift-pressure', receive)
  },
})
