const { app, BrowserWindow, Menu, session, systemPreferences } = require('electron')
const path = require('node:path')

function openWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 936,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#0d0f14',
    title: 'Rift',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.loadFile(path.join(__dirname, '../dist/index.html'))
}
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    if (!contents?.getURL().startsWith('file:')) return callback(false)
    if (permission === 'media' && details.mediaTypes?.join() === 'audio') {
      return callback(process.platform !== 'darwin' || (await systemPreferences.askForMediaAccess('microphone')))
    }
    callback(permission === 'midi')
  })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  )
  openWindow()
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) openWindow()
  })
})
app.on('window-all-closed', () => app.quit())
