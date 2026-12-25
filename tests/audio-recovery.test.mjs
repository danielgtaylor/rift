import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { celloWave, guitarWave, pianoWave, preset } from '../src/model.ts'
import { mediaDuration } from '../src/clip.ts'
import { sineWave } from '../src/basic.ts'

const flush = () => new Promise((resolve) => setImmediate(resolve))

// Stub the Vite URL and the browser boundary, as in audio.test.mjs.
const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith('/render-worker.ts?worker&url'))
      return { format: 'module', shortCircuit: true, source: 'export default "worklet.js"' }
    return next(url, context)
  },
})
const listeners = []
globalThis.document = {
  hidden: false,
  getElementById: () => null,
  addEventListener: (_, listener) => listeners.push(listener),
}
globalThis.window = { setTimeout }
globalThis.matchMedia = () => ({ matches: false })
const contexts = []
let onResume = () => {}
let decoded = 0
globalThis.AudioContext = class {
  state = 'running'
  currentTime = 1
  suspended = 0
  audioWorklet = { addModule: async () => {} }
  constructor() {
    contexts.push(this)
  }
  createAnalyser() {
    return { connect() {} }
  }
  async suspend() {
    this.suspended++
    this.state = 'suspended'
  }
  async resume() {
    this.state = 'running'
    onResume(this)
  }
  async close() {
    this.state = 'closed'
  }
  async decodeAudioData() {
    decoded++
    return { duration: 1, length: 200, numberOfChannels: 1, getChannelData: () => new Float32Array(200) }
  }
}
globalThis.AudioWorkletNode = class {
  messages = []
  port = { postMessage: (m) => this.messages.push(m), close() {} }
  connect(node) {
    return node
  }
}
const { audio, exportSources, samples } = await import('../src/audio.ts')
const { banks } = await import('../src/sound.ts')
hooks.deregister()
audio.song = preset()

function leaveAndReturn() {
  for (const hidden of [true, false]) {
    document.hidden = hidden
    for (const listener of listeners) listener()
  }
}

test('a song is prepared before the first touch without opening an audio context', async () => {
  const { tracks, parts } = audio.song
  const sounds = new Set(tracks.map((t) => t.sample).filter((id) => id >= 0))
  const waves = parts.flatMap((part) => part.oscs.map((osc) => osc.wave)).filter((id) => id < sineWave)
  audio.prepare()
  // Every piece is a task of its own, so allow a few more turns than there are pieces.
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 2))
  assert.deepEqual(new Set(Object.keys(samples).map(Number)), sounds)
  for (const wave of waves) assert.ok(banks[wave])
  assert.equal(contexts.length, 0)
})

test('only a clock that is stuck after returning is restarted, then rebuilt', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const errors = []
  audio.onError = (message) => errors.push(message)
  const wait = async () => {
    t.mock.timers.tick(300)
    await flush()
  }
  audio.send('start')
  await audio.ready
  const [first] = contexts
  const { node } = audio

  // A stopped clock means nothing until the app has been away.
  audio.send('note')
  await wait()
  await wait()
  assert.equal(first.suspended, 0)

  // A healthy context is never interrupted.
  leaveAndReturn()
  audio.send('note')
  first.currentTime += 0.3
  await wait()
  await wait()
  assert.equal(first.suspended, 0)

  // Nothing happens before a touch, or during a microphone take.
  leaveAndReturn()
  await wait()
  audio.setMicrophone(true)
  audio.send('note')
  await wait()
  assert.equal(first.suspended, 0)
  audio.setMicrophone(false)

  // A restart that works keeps the engine.
  onResume = (context) => (context.currentTime += 0.1)
  audio.send('note')
  await wait()
  assert.equal(first.suspended, 1)
  await wait()
  assert.equal(audio.context, first)
  assert.deepEqual(errors, [])

  // One that doesn't replaces it, and hands over the recording so far.
  onResume = () => {}
  const takes = []
  audio.onCapture = (pcm, done) => takes.push([pcm.length, done])
  leaveAndReturn()
  audio.send('note')
  await wait()
  assert.equal(audio.context, first)
  await wait()
  await audio.ready
  assert.equal(contexts.length, 2)
  assert.equal(audio.context, contexts[1])
  assert.equal(first.state, 'closed')
  assert.equal(errors.length, 1)
  assert.deepEqual(takes, [[0, true]])
  node.port.onmessage({ data: { pcm: new Int16Array(8), done: false } })
  assert.equal(takes.length, 1)
  await wait()
  assert.equal(contexts.length, 2)
  audio.onCapture = undefined
})

test('returning to the page asks a running engine for fresh reports', async () => {
  audio.send('start')
  await audio.ready
  for (const on of [true, false]) {
    audio.watch(on)
    const sent = audio.node.messages.length
    leaveAndReturn()
    assert.deepEqual(audio.node.messages.slice(sent), [{ type: 'watch', on }])
  }
})

test('each factory sound, wave bank and recording is sent once, with the first song that uses it', async () => {
  audio.send('start')
  await audio.ready
  const { messages } = audio.node
  const ids = (m) => Object.keys(m.samples).map(Number)
  const bankIds = (m) => new Set(Object.keys(m.banks).map(Number))
  const initial = messages.find((m) => m.type === 'sync')
  assert.ok(ids(initial).length > 0 && ids(initial).length <= 5)
  // A missing bank would be built in the middle of an audio block.
  const waves = audio.song.parts.flatMap((part) => part.oscs.map((osc) => osc.wave))
  assert.ok(waves.some((wave) => wave < sineWave))
  assert.deepEqual(bankIds(initial), new Set(waves.filter((wave) => wave < sineWave)))
  audio.sync(audio.song)
  assert.deepEqual(ids(messages.at(-1)), [])
  assert.deepEqual(bankIds(messages.at(-1)), new Set())
  const next = structuredClone(audio.song)
  const added = [0, 1, 2, 3, 4].find((wave) => !waves.includes(wave))
  next.parts[1].oscs[1].wave = added
  next.parts[1].oscs[0].wave = sineWave
  next.tracks[2].sample = 0
  next.tracks[3].sample = 21
  audio.sync(next)
  assert.deepEqual(ids(messages.at(-1)), [0])
  assert.deepEqual(bankIds(messages.at(-1)), new Set([added]))
  const played = structuredClone(next)
  played.parts[0].oscs[0].wave = pianoWave
  played.parts[1].oscs[0].wave = guitarWave
  assert.deepEqual(messages.at(-1).recordings, {})
  audio.sync(played)
  assert.deepEqual(Object.keys(messages.at(-1).recordings), ['piano', 'guitar'])
  assert.equal(messages.at(-1).recordings.guitar.length, 8)
  audio.sync(played)
  assert.deepEqual(messages.at(-1).recordings, {})
})

test('an export gets the sounds and recordings its song plays', () => {
  const song = structuredClone(audio.song)
  song.parts[0].oscs[0].wave = celloWave
  song.parts[1].oscs[0].wave = guitarWave
  const sources = exportSources(song)
  assert.ok(sources.samples[song.tracks[2].sample].length)
  assert.deepEqual(Object.keys(sources.recordings), ['cello', 'guitar'])
  assert.equal(sources.recordings.cello.zones.length, 7)
})

test('an import is measured before decoding, and always lets go of its URL', async (t) => {
  const revoked = []
  t.mock.method(URL, 'createObjectURL', () => 'blob:test')
  t.mock.method(URL, 'revokeObjectURL', (url) => revoked.push(url))
  let load
  document.createElement = () => ({
    duration: NaN,
    set src(_) {
      queueMicrotask(() => load(this))
    },
    removeAttribute() {},
    load() {},
  })
  const metadata = (duration) => (media) => {
    media.duration = duration
    media.onloadedmetadata()
  }
  const blob = new Blob(['x'])
  load = metadata(12)
  assert.equal(await mediaDuration(blob), 12)
  load = metadata(Infinity)
  assert.equal(await mediaDuration(blob), undefined)
  load = (media) => media.onerror()
  assert.equal(await mediaDuration(blob), undefined)
  load = () => {}
  assert.equal(await mediaDuration(blob, 5), undefined)
  assert.equal(revoked.length, 4)

  const file = new File(['x'], 'long.wav')
  load = metadata(600)
  await assert.rejects(audio.decode(file), /60 seconds/)
  assert.equal(decoded, 0)
  // An uncertain length, or one of our own takes, goes straight to the decoder.
  load = metadata(61)
  assert.equal((await audio.decode(file)).length, 200)
  load = metadata(600)
  assert.equal((await audio.decode(blob)).length, 200)
  assert.equal(decoded, 2)
  delete document.createElement
  assert.equal((await audio.decode(file)).length, 200)
})
