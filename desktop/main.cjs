const { app, BrowserWindow, Menu, session, systemPreferences, dialog, ipcMain, shell } = require('electron')
const { buildID, macIdentity } = require('./identity.cjs')
const path = require('node:path')
const { saveFile } = require('./save.cjs')
const { Recovery } = require('./recovery.cjs')
const { pathToFileURL } = require('node:url')
const entry = path.join(__dirname, '../dist/index.html')
const packagedMac = process.platform === 'darwin' && app.isPackaged
let identity

function focusRift() {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return openWindow()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function openWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 936,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#0d0f14',
    title: identity?.title ?? 'Rift',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  if (identity) win.on('page-title-updated', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: 'Close Rift without saving?',
      detail: 'You could lose your latest changes or recording.',
      buttons: ['Keep working', 'Close anyway'],
      defaultId: 0,
      cancelId: 0,
    })
    // In Electron, preventing this event allows the unload.
    if (choice === 1) event.preventDefault()
  })
  const recovery = new Recovery()
  const reload = () => {
    if (win.isDestroyed()) return
    win.loadFile(entry).catch((error) => console.error('Could not reload Rift', error.message))
  }
  win.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return
    console.error('Rift renderer stopped:', reason)
    // Let Electron finish tearing down the old renderer first.
    if (recovery.shouldReload()) return void setImmediate(reload)
    dialog
      .showMessageBox(win, {
        type: 'error',
        message: 'Rift keeps stopping',
        detail: 'It stopped three times within a minute. Reload to try again from the last autosave.',
        buttons: ['Reload', 'Quit'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response !== 0) return app.quit()
        recovery.reset()
        reload()
      })
  })
  win.loadFile(entry)
}
if (packagedMac) {
  // Read the bytes of the archive itself. Electron's regular fs treats it as a folder.
  const id = buildID(require('original-fs').readFileSync(app.getAppPath()))
  identity = macIdentity(app.getPath('exe'), app.getPath('home'), app.getVersion(), id)
}
if (identity && !app.requestSingleInstanceLock(identity)) app.quit()
else app.whenReady().then(ready)

function ready() {
  if (identity) {
    app.setAboutPanelOptions({
      applicationVersion: app.getVersion(),
      version: identity.id,
      credits: identity.bundle,
    })
    app.on('second-instance', (_event, _argv, _cwd, other) => {
      focusRift()
      if (other?.id === identity.id && other.bundle === identity.bundle) return
      dialog
        .showMessageBox(BrowserWindow.getAllWindows()[0], {
          type: 'info',
          message: 'Another copy of Rift is already open',
          detail:
            identity.title +
            '\n' +
            identity.bundle +
            '\n\nSave your work and quit this copy before opening a different one.',
          buttons: ['Keep working', 'Show open copy in Finder'],
          cancelId: 0,
        })
        .then(({ response }) => {
          if (response === 1) shell.showItemInFolder(identity.bundle)
        })
    })
  }
  // The renderer can suggest a filename. Only the native picker can choose the path.
  ipcMain.handle('rift-save', async (event, name, data) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (
      !win ||
      event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== pathToFileURL(entry).href
    )
      throw Error('Unexpected save request')
    if (typeof name !== 'string' || path.basename(name) !== name || !(data instanceof ArrayBuffer))
      throw Error('Invalid export')
    const ext = path.extname(name).slice(1)
    const magic = new Map([
      ['rift', 'RIFT'],
      ['wav', 'RIFF'],
      ['mid', 'MThd'],
      ['zip', 'PK'],
    ]).get(ext)
    const bytes = Buffer.from(data)
    if (!magic || bytes.toString('latin1', 0, magic.length) !== magic) throw Error('Invalid file format')
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: name,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    })
    if (canceled || !filePath) return false
    await saveFile(filePath, bytes)
    return true
  })
  session.defaultSession.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    if (!contents?.getURL().startsWith('file:')) return callback(false)
    if (permission === 'media' && details.mediaTypes?.join() === 'audio') {
      return callback(
        process.platform !== 'darwin' || (await systemPreferences.askForMediaAccess('microphone')),
      )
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
          ...(identity
            ? [
                { label: 'Show Rift in Finder', click: () => shell.showItemInFolder(identity.bundle) },
                { type: 'separator' },
              ]
            : []),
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
  if (process.platform === 'darwin') {
    try {
      const listen = require('../dist/trackpad.node')
      listen((value) => BrowserWindow.getFocusedWindow()?.webContents.send('rift-pressure', value))
    } catch (error) {
      console.warn('Native trackpad pressure unavailable', error.message)
    }
  }
  openWindow()
  app.on('activate', focusRift)
}
app.on('window-all-closed', () => app.quit())
