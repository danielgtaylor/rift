import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { preset } from '../src/model.ts'

test('a stopped worklet preserves the live mix and only rebuilds on explicit playback', async (t) => {
  // Stub the Vite URL and Web Audio boundary. Use the real recorder and WAV writer.
  const hooks = registerHooks({
    load(url, context, next) {
      if (url.endsWith('/render-worker.ts?worker&url'))
        return { format: 'module', shortCircuit: true, source: 'export default "worklet.js"' }
      return next(url, context)
    },
  })
  t.after(() => hooks.deregister())
  globalThis.document = { getElementById: () => null }
  globalThis.window = { setTimeout }
  globalThis.matchMedia = () => ({ matches: false })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  globalThis.AudioContext = class {
    state = 'running'
    audioWorklet = { addModule: async () => {} }
    createAnalyser() {
      return { connect() {} }
    }
    async close() {
      this.state = 'closed'
    }
  }
  globalThis.AudioWorkletNode = class {
    messages = []
    port = { postMessage: (m) => this.messages.push(m.type), close() {} }
    connect(node) {
      return node
    }
  }
  const { audio } = await import('../src/audio.ts')
  const { Capture } = await import('../src/capture.ts')
  audio.song = preset()
  const session = new Capture('Live mix', 2, 'Test')
  let result
  await session.start((take) => (result = take))
  const { node, context } = audio
  audio.send('metro', { on: true })
  const pcm = new Int16Array(128).fill(123)
  node.port.onmessage({ data: { pcm, done: false } })
  session.stop()
  node.onprocessorerror()
  assert.equal(context.state, 'closed')
  assert.equal(audio.onCapture, undefined)
  assert.deepEqual(new Int16Array(await result.blob.slice(44).arrayBuffer()), pcm)

  audio.send('start')
  assert.equal(audio.ready, undefined)
  now += 1500
  audio.send('pressure', { id: 'a', value: 0.5 })
  assert.equal(audio.ready, undefined)
  audio.send('start')
  await audio.ready
  node.onprocessorerror() // A late error from the old node cannot stop the replacement.
  assert.deepEqual(audio.node.messages, ['sync', 'metro', 'start'])
})
