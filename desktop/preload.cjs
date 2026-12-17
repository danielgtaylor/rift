const { contextBridge, ipcRenderer } = require('electron')

// Expose just a normalized number, never the IPC event or a generic send API.
contextBridge.exposeInMainWorld('riftTrackpad', {
  listen(callback) {
    const receive = (_event, value) => callback(value)
    ipcRenderer.on('rift-pressure', receive)
    return () => ipcRenderer.removeListener('rift-pressure', receive)
  },
})
