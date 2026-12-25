import assert from 'node:assert/strict'
import test from 'node:test'
import { newBeat } from '../src/model.ts'

const rate = 48000
test('the engine reports while something sounds or is watched, and rests in silence', async () => {
  let Instrument
  Object.assign(globalThis, {
    sampleRate: rate,
    currentTime: 0,
    AudioWorkletProcessor: class {
      port = { postMessage: (m) => m.display && reports.push(structuredClone(m)) }
    },
    registerProcessor: (_, type) => (Instrument = type),
  })
  const { registerInstrument } = await import('../src/processor.ts')
  registerInstrument()
  const node = new Instrument()
  const send = (data) => node.port.onmessage({ data })
  let reports = []
  const left = new Float32Array(128),
    right = new Float32Array(128)
  const run = (seconds) => {
    reports = []
    for (let i = 0; i < seconds * rate; i += 128) node.process([], [[left, right]])
    return reports
  }
  const swing = (report) => Math.max(...report.values[0].map(Math.abs))
  const song = newBeat()
  song.parts[0].lfos[0].on = true
  song.parts[0].lfos[0].routes = [{ slot: 10, amount: 1 }]
  song.tracks.forEach((t) => (t.rack.bypass = true))
  const { rack } = song.tracks[0]
  rack.bypass = false
  rack.glitchMode = 'Trance Gate'
  rack.fx.forEach((fx, i) => (fx.on = i === 4))
  send({ type: 'sync', song, tables: [] })
  run(3)
  assert.equal(run(1).length, 0)

  // A key wakes the page and the needle.
  send({ type: 'note', note: 60, velocity: 0.8, id: 'a', part: 0 })
  let live = run(1)
  assert.ok(live.length > 25 && live.every((r) => r.sounding))
  assert.ok(Math.max(...live.map(swing)) > 0.1)
  assert.ok(live.some((r) => r.glitches[0].step > 0))

  // Letting go brings both back to rest. The last report must leave nothing lit.
  send({ type: 'off', id: 'a' })
  live = run(12)
  const last = live.at(-1)
  assert.ok(live.length > 45 && live.length < 11 * 30)
  assert.equal(swing(last), 0)
  assert.deepEqual(last.glitches[0], { cut: '', step: -1 })
  assert.equal(last.parts[0].voices.length, 0)
  assert.equal(run(1).length, 0)

  // News in silence gets one answer, so an edit cannot leave the page stale.
  send({ type: 'sync', song, tables: [] })
  assert.equal(run(1).length, 1)

  // A page that comes back gets enough reports to settle its graphs, then rest.
  send({ type: 'watch', on: false })
  live = run(3)
  assert.ok(live.length > 40 && live.length < 50)
  assert.ok(live.every((r) => swing(r) === 0 && r.glitches[0].step === -1))
  assert.ok(live.filter((r) => r.sounding).length > 40)

  // An open LFO keeps its marker and needle moving without a sound.
  send({ type: 'watch', on: true })
  run(2)
  live = run(1)
  assert.ok(live.length > 25 && live.every((r) => !r.sounding))
  assert.notEqual(live[0].parts[0].cycles[0], live.at(-1).parts[0].cycles[0])
  assert.ok(Math.max(...live.map(swing)) > 0.1)
  send({ type: 'watch', on: false })
  assert.equal(swing(run(2).at(-1)), 0)
  assert.equal(run(1).length, 0)

  // Quiet bars of a playing song still count as playing.
  song.patterns.forEach((pattern) => pattern.forEach((row) => row.fill(null)))
  send({ type: 'sync', song, tables: [] })
  send({ type: 'start' })
  run(3)
  assert.ok(run(1).length > 25)
  send({ type: 'stop' })
  run(3)
  assert.equal(run(1).length, 0)
})
