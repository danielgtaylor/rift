import test from 'node:test'
import assert from 'node:assert/strict'
import '../src/instruments.ts'
import { Engine } from '../src/engine.ts'
import { initPart, makeStep, newBeat, preset, shapes } from '../src/model.ts'
import { filterSlot, pitchSlot } from '../src/modulation.ts'
import { makeSample, wave, waveBank } from '../src/sound.ts'
import { oscillator, strikeDecay, stringDecay } from '../src/synth.ts'
import { padWave } from '../src/wavetable.ts'

const rate = 16000
const render = (e, frames) => {
  const left = new Float32Array(frames)
  e.render(left, new Float32Array(frames))
  return left
}
const held = (id) => Object.keys(id).map(Number)

test('an engine makes only the sounds its song uses, and a switch arrives with the next sync', () => {
  const song = newBeat()
  const used = [...new Set(song.tracks.map((t) => t.sample).filter((id) => id >= 0))].sort((a, b) => a - b)
  const own = makeSample(used[0], rate)
  const clip = new Float32Array(rate).fill(0.1)
  const samples = []
  samples[used[0]] = own
  samples[21] = clip
  const e = new Engine(song, rate, { samples })
  assert.deepEqual(held(e.samples), [...used, 21].sort((a, b) => a - b))
  assert.equal(e.samples[used[0]], own)
  assert.equal(e.samples[21], clip)

  const next = structuredClone(song)
  next.tracks[2].sample = 0
  next.parts[0].oscs[0].wave = padWave
  assert.equal(e.samples[0], undefined)
  e.sync(next)
  assert.deepEqual(e.samples[0], makeSample(0, rate))
  assert.ok(e.synths[0].tables[0].some(Boolean))
  e.hit(2, 1)
  assert.equal(e.hits[0].data, e.samples[0])
})

test('the worklet uses the sounds it is sent and ignores invalid controls', async (t) => {
  let Instrument
  Object.assign(globalThis, {
    sampleRate: rate,
    currentTime: 0,
    AudioWorkletProcessor: class {
      port = { postMessage() {} }
    },
    registerProcessor: (_, type) => (Instrument = type),
  })
  t.after(() => {
    for (const name of ['sampleRate', 'currentTime', 'AudioWorkletProcessor', 'registerProcessor'])
      delete globalThis[name]
  })
  const { registerInstrument } = await import('../src/processor.ts')
  registerInstrument()
  const node = new Instrument()
  const send = (data) => node.port.onmessage({ data })
  const song = newBeat()
  const first = song.tracks[2].sample
  const samples = []
  samples[first] = new Float32Array(100)
  send({ type: 'sync', song, tables: [], samples })
  assert.equal(node.engine.samples[first], samples[first])

  const next = structuredClone(song)
  next.tracks[2].sample = 0
  const more = []
  more[0] = new Float32Array(200)
  send({ type: 'sync', song: next, tables: [], samples: more })
  assert.equal(node.engine.samples[0], more[0])
  assert.equal(node.engine.samples[first], samples[first])

  for (const type of ['tilt', 'bend', 'mod']) {
    send({ type, value: 0.5 })
    send({ type, value: NaN })
    assert.equal(node.engine[type], 0.5)
  }
  send({ type: 'note', note: 60, velocity: 0.8, id: 'a', part: 0, duration: NaN })
  assert.equal(node.engine.synths[0].voices.length, 0)
})

test('every wave sounds as soon as a song selects it', () => {
  const song = newBeat()
  initPart(song, 0)
  song.parts[0].oscs[1].on = false
  const e = new Engine(song, 16000)
  const left = new Float32Array(1600)
  for (let wave = 0; wave < shapes.length; wave++) {
    const next = structuredClone(song)
    next.parts[0].oscs[0].wave = wave
    e.sync(next)
    e.silence(false, true)
    e.note(60, 0.8, 'key', Infinity, 0)
    e.render(left, new Float32Array(1600))
    assert.ok(Math.max(...left) > 0.001, shapes[wave])
  }
})

test('sharing decays between unison voices leaves every struck oscillator bit-identical', () => {
  // The original per-voice formulas.
  function reference(id, phase, position, warp, v, seconds) {
    const random = () => (v.seed = (Math.imul(v.seed, 1664525) + 1013904223) | 0) / 2147483648
    if (id === 9)
      return (
        wave(9, phase, position * Math.exp(-seconds * (2 + warp * 17)), 0) *
        Math.exp(-seconds * (0.71 + warp * 3))
      )
    if (id === 15) {
      const attack = Math.exp(-seconds * 132)
      const pick = random() * 0.31 * attack
      const tone = position * (0.54 + 0.46 * Math.exp(-seconds * (4 + warp * 24)))
      return wave(id, phase - 0.052 * attack, tone, warp * 0.15) + pick
    }
    return wave(id, phase, position, id === 14 ? 0 : warp)
  }
  for (const id of [0, 9, 10, 14, 15, 16]) {
    waveBank(id)
    const a = { seed: 8940, velocity: 0.7 },
      b = { ...a }
    for (let i = 0; i < 400; i++) {
      const seconds = i / 700,
        warp = (i % 7) / 6,
        position = (i % 11) / 10
      const strike = strikeDecay(id, warp, seconds),
        string = stringDecay(id, warp, seconds)
      for (let u = 0; u < 3; u++) {
        const phase = i * 0.137 + u * 0.111
        assert.equal(
          oscillator(id, phase, position, warp, a, strike, string),
          reference(id, phase, position, warp, b, seconds),
        )
      }
    }
  }
})

test('quick notes with a long release never cut off a held key', () => {
  const song = newBeat()
  initPart(song, 0)
  song.parts[0].env.release = 3
  const e = new Engine(song, rate)
  const { voices } = e.synths[0]
  e.note(48, 0.8, 'held')
  render(e, 64)
  for (let i = 0; i < 20; i++) {
    e.note(60 + i, 0.8, 'tap')
    render(e, 64)
    e.off('tap')
    render(e, 64)
    assert.ok(voices.length <= 16)
  }
  assert.ok(voices.some((v) => v.id === 'held' && v.gate === Infinity))
  // The faintest released voice goes first, wherever it is in the list.
  const faint = voices.filter((v) => v.age >= v.gate)[5]
  faint.level = 0.0001
  e.note(90, 0.8, 'next')
  assert.ok(!voices.includes(faint))
  assert.equal(voices.length, 16)
})

test('taps queued before a block, drum hits and a full set of held keys respect the voice limit', () => {
  const e = new Engine(newBeat(), rate)
  const { voices } = e.synths[0]
  e.note(48, 0.8, 'held')
  for (let i = 0; i < 20; i++) {
    e.note(60, 0.8, 'tap')
    e.off('tap')
  }
  assert.equal(voices.length, 16)
  assert.equal(voices[0].id, 'held')
  e.note(60, 0.8, 'pad', Infinity, 6)
  for (let i = 0; i < 40; i++) e.hit(2, 0.8)
  assert.equal(e.hits.length, 32)
  assert.equal(e.hits[0].key.id, 'pad')
  e.silence(false, true)
  for (let i = 0; i < 17; i++) e.note(40 + i, 0.8, 'key' + i)
  assert.equal(voices.length, 16)
  assert.equal(voices[0].id, 'key1')
})

// The transport's own position, from the current step and the frames left in it.
function gridBeat(e) {
  const { bpm, swing } = e.song
  const end = ((e.step + 1) >> 1) * 0.5 + (e.step & 1 ? 0 : 0.25 * (1 + swing))
  return end - (e.remaining * bpm) / (60 * e.rate)
}
function assertOnGrid(e) {
  const drift = (e.beat - gridBeat(e)) / 4
  assert.ok(Math.abs(drift - Math.round(drift)) < 1e-6, 'off by ' + (drift - Math.round(drift)) * 4)
}

test('the effect clock returns to the step grid after tempo and swing changes', () => {
  for (const order of [undefined, [0, 1, 1], [2]]) {
    const song = { ...newBeat(), swing: 0.3, chain: !!order, order }
    const e = new Engine(song, rate)
    e.start()
    render(e, 700)
    assertOnGrid(e)
    for (const [bpm, swing] of [
      [60, 0.3],
      [220, 0],
      [50, 0.65],
      [137, 0.2],
    ]) {
      e.sync({ ...e.song, bpm, swing })
      render(e, Math.ceil(e.remaining) + 1)
      assertOnGrid(e)
      render(e, 3333)
      assertOnGrid(e)
    }
  }
})

test('a steady beat keeps counting bars across loops, and pause resumes in place', () => {
  const e = new Engine(newBeat(), rate) // 120 BPM: a bar is 32000 frames.
  e.start()
  render(e, 32000 * 3 + 1000)
  assert.ok(Math.abs(e.beat - 12.125) < 1e-6)
  e.pause()
  render(e, 777)
  e.sync({ ...e.song, bpm: 90 })
  e.resume()
  assertOnGrid(e)
  const before = e.beat
  render(e, 1)
  assert.ok(Math.abs(e.beat - before - 90 / 60 / rate) < 1e-9)
  render(e, 5000)
  assertOnGrid(e)
})

test('invalid live input is dropped before it reaches a voice', () => {
  const e = new Engine(newBeat(), rate)
  e.note(NaN, 0.8, 'a')
  e.note(60, NaN, 'b')
  e.note(60, 0.8, 'c', NaN)
  e.note(60, 0.8, 'd', Infinity, 0, Infinity)
  e.hit(2, NaN)
  assert.equal(e.synths[0].voices.length + e.hits.length, 0)
  e.note(60, 0.8, 'tap')
  e.off('tap', NaN)
  assert.equal(e.synths[0].voices[0].gate, 0.05 * rate)
})

test('an invalid number costs one silent block, then notes and the beat carry on', () => {
  const song = preset()
  for (const rows of song.patterns) for (const row of rows) row.fill(null)
  delete song.punches
  song.parts[0].filter.on = true
  Object.assign(song.parts[0].lfos[0], { on: true, routes: [{ slot: filterSlot, amount: 0.1 }] })
  const poison = [
    (e) => (e.synths[0].left.i1 = NaN),
    (e) => e.synths[0].modulation.output.fill(NaN),
    (e) => (e.output.dcR = Infinity),
    (e) => (e.gain = NaN),
    (e) => (e.beat = NaN),
  ]
  for (const spoil of poison) {
    const e = new Engine(song, rate)
    e.start()
    e.note(60, 0.9, 'key')
    render(e, 1024)
    spoil(e)
    const left = new Float32Array(128).fill(1),
      right = left.slice(),
      bus = new Float32Array(256).fill(1)
    const stems = song.tracks.map(() => new Float32Array(256))
    assert.equal(e.render(left, right, stems, bus), 256)
    for (const data of [left, right, bus, ...stems]) assert.ok(data.every((v) => v === 0), String(spoil))
    const { step } = e
    e.note(64, 0.9, 'next')
    const after = render(e, 4000)
    assert.ok(after.every(Number.isFinite), String(spoil))
    assert.ok(after.some((v) => Math.abs(v) > 0.001), String(spoil))
    assert.ok(e.playing && e.step !== step)
  }
})

// Phases are whole numbers within a chunk, and a NaN would turn into 0 there.
test('an invalid pitch or warp never stays in the voices', () => {
  const warpSlot = 1
  for (const id of [0, 8, 13, 16, 29]) {
    waveBank(id)
    for (const slot of [undefined, pitchSlot, warpSlot]) {
      const song = newBeat()
      initPart(song, 0)
      const [part] = song.parts
      part.oscs[0].wave = id
      part.oscs[1].on = false
      if (slot !== undefined) Object.assign(part.lfos[0], { on: true, routes: [{ slot, amount: 0.001 }] })
      const e = new Engine(song, rate)
      const { output } = e.synths[0].modulation
      e.note(60, 0.9, 'key')
      render(e, 1024)
      if (slot === undefined) e.bend = NaN
      else output.fill(NaN)
      render(e, 1024)
      const name = `${shapes[id]}, ${slot === undefined ? 'bend' : 'slot ' + slot}`
      assert.ok(Number.isFinite(e.bend) && output.every(Number.isFinite), name)
      e.off('key')
      render(e, rate)
      e.note(64, 0.9, 'next')
      assert.ok(render(e, 4000).some((v) => Math.abs(v) > 0.001), name)
    }
  }
})

test('a sequenced note still starts on its exact frame when the engine is full', () => {
  const song = newBeat()
  song.patterns[0][0][1] = makeStep(72)
  const e = new Engine(song, rate)
  for (let i = 0; i < 16; i++) e.note(40 + i, 0.8, 'key' + i)
  e.start()
  render(e, 2010) // The second step starts 2000 frames in.
  const note = e.synths[0].voices.find((v) => v.id === 'seq')
  assert.equal(note.age, 10)
})
