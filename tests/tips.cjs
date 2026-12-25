// Optional UI regression. Use the app's own Vite modules and Electron, with
// an in-memory browser session and no connection to the desktop project library.
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')

const profile = mkdtempSync(join(tmpdir(), 'rift-tips-'))
app.setPath('userData', profile)
app.commandLine.appendSwitch('mute-audio')
app.on('quit', () => rmSync(profile, { recursive: true, force: true }))

async function check() {
  const store = await import('/src/store.ts')
  const s = store.state
  const find = (selector) => document.querySelector(selector)
  const frame = () => new Promise(requestAnimationFrame)
  const click = async (selector) => {
    expect(find(selector), 'Missing ' + selector)
    find(selector).click()
    await frame()
  }
  const key = async (key) => {
    document.activeElement.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
    await frame()
  }
  const expect = (test, message) => {
    if (!test) throw Error(message)
  }
  const snapshot = () =>
    JSON.stringify([
      s.song,
      s.dirty,
      s.playing,
      s.step,
      s.bar,
      s.pinnedPattern,
      s.writer?.column,
      store.canUndo(),
      store.canUndo(true),
    ])
  let plays = 0
  HTMLMediaElement.prototype.play = async () => {
    plays++
  }

  const start = performance.now()
  while (!find('.play')) {
    expect(performance.now() - start < 6000, 'Rift did not load')
    await frame()
  }
  await frame()
  const before = snapshot()
  find('.knob[aria-label="Resonance"]').focus()
  await key('Enter')
  expect(find('.knob-editor input'), 'Knob editor did not open')
  find('.knob-editor input').value = '37'
  await click('.knob-editor .tips-button')
  expect(s.tip === 'Resonance', 'Wrong knob topic')
  await click('.tips-topics button')
  await key('Escape')
  expect(find('.knob-editor input').value === '37', 'Lost typed value')
  expect(document.activeElement.matches('.knob-editor .tips-button'), 'Lost focus')
  await click('.knob-editor header [title="Close"]')

  await click('.chain-order')
  await click('[aria-label="Add pattern B"]')
  const draft = find('.chain-timeline').textContent
  // Simulate the transport running without actually starting the sequencer.
  s.playing = true
  await click('.chain-editor .tips-button')
  expect(s.tip === 'Chain', 'Wrong order topic')
  await click('.tips-modes button:last-child')
  await click('.tips-topics button')
  expect(plays === 0, 'Opening or changing tips played audio')
  expect(s.playing && find('.tips-sound').disabled, 'Playback was disturbed or examples enabled')
  await click('.tips-pause')
  expect(!s.playing && plays === 0, 'Pause should only pause')
  expect(document.activeElement === find('.tips-sound'), 'Pause did not focus Play A')
  await click('.tips-sound')
  expect(plays === 1, 'Play A did not play exactly once')
  await key('Escape')
  expect(find('.chain-timeline').textContent === draft, 'Lost order draft')
  await click('[aria-label="Cancel changes"]')
  expect(snapshot() === before, 'Tips changed the project, history or transport')

  store.beginWriting(0, 0, 0)
  expect(s.writer && !s.audition, 'Step entry not active')
  await frame()
  const armed = snapshot()
  await click('.modulation .tips-button')
  store.noteOn(60, 'midi-test')
  store.noteOff('midi-test')
  await key('Escape')
  expect(snapshot() === armed, 'Note recorded or cursor moved behind Tips')
}

app
  .whenReady()
  .then(async () => {
    const { createServer } = await import('vite')
    const server = await createServer({
      cacheDir: join(profile, 'vite'),
      server: { host: '127.0.0.1', port: 0, hmr: false },
    })
    try {
      await server.listen()
      const win = new BrowserWindow({
        show: false,
        width: 1440,
        height: 900,
        webPreferences: { partition: 'tips-test', backgroundThrottling: false },
      })
      await win.loadURL(server.resolvedUrls.local[0])
      await win.webContents.executeJavaScript('(' + check.toString() + ')()')
      console.log('Tips, drafts, transport and step entry passed')
    } finally {
      await server.close()
    }
  })
  .then(
    () => app.quit(),
    (error) => {
      console.error(error)
      app.exit(1)
    },
  )
