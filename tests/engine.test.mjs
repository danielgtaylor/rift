import test from 'node:test'
import assert from 'node:assert/strict'
import { preset, presets, stepDuration, gateSeconds, gateSteps, keyboardOctave, makeStep } from '../src/model.ts'
import { Engine } from '../src/engine.ts'
import { Rack } from '../src/effects.ts'
import { renderLoop } from '../src/export.ts'

test('swing preserves the beat and a chain advances after 16 steps', () => {
  const song = preset()
  song.chain = true
  const { bpm, swing } = song
  const pair = stepDuration(bpm, swing, 0) + stepDuration(bpm, swing, 1)
  assert.ok(Math.abs(pair - 30 / bpm) < 1e-9)
  const engine = new Engine(song, 24000)
  const steps = []
  engine.onStep = (step, pattern) => steps.push([step, pattern])
  engine.start()
  const frames = Math.ceil((24000 * 240) / bpm) + 1
  engine.render(new Float32Array(frames), new Float32Array(frames))
  assert.deepEqual(steps.slice(-2), [
    [15, 0],
    [0, 1],
  ])
})

test('recording a held key preserves its duration on either half of a swung beat', () => {
  const song = preset()
  song.swing = 0.57
  for (const column of [0, 1, 15]) {
    for (const length of [0.125, 1, 1.3, 2, 3.8, 16]) {
      const held = gateSeconds(song, column, length)
      assert.ok(Math.abs(gateSteps(song, column, held) - length) < 1e-10)
    }
  }
})

test('mute, solo and pause fade sequenced samples without cutting a live pad or key', () => {
  const song = preset()
  const rows = song.patterns[0]
  for (const row of rows) row.fill(null)
  rows[2][0] = makeStep()
  rows[3][0] = makeStep()
  song.tracks[3].chromatic = true
  const engine = new Engine(song, 24000)
  const render = () => engine.render(new Float32Array(256), new Float32Array(256))
  engine.start()
  render()
  engine.hit(2, 1)
  engine.note(60, 1, 'finger', Infinity, 3)
  song.tracks[2].mute = true
  engine.sync(song)
  render()
  assert.deepEqual(
    engine.hits.map((h) => h.track),
    [3, 2, 3],
  )
  song.tracks[0].solo = true
  engine.sync(song)
  render()
  assert.deepEqual(
    engine.hits.map((h) => h.track),
    [2, 3],
  )
  engine.pause()
  render()
  assert.deepEqual(
    engine.hits.map((h) => h.track),
    [2, 3],
  )
})

test('every factory preset produces finite audible stereo output', () => {
  for (const [index, { name }] of presets.entries()) {
    const engine = new Engine(preset(index), 24000)
    engine.start()
    const channels = [new Float32Array(6000), new Float32Array(6000)]
    engine.render(...channels)
    for (const data of channels) {
      assert.ok(data.every(Number.isFinite), name)
      assert.ok(
        data.some((v) => Math.abs(v) > 0.02),
        name,
      )
    }
  }
})

test('a tap released before the first audio buffer sounds and ends on its own', () => {
  const engine = new Engine(preset(), 24000)
  engine.note(60, 0.8, 'finger')
  engine.off('finger', 0.08)
  const left = new Float32Array(2400)
  engine.render(left, new Float32Array(left.length))
  assert.ok(left.some((v) => Math.abs(v) > 0.02))
  assert.equal(engine.synths[0].voices[0].gate, 1920)
  engine.render(new Float32Array(8000), new Float32Array(8000))
  assert.equal(engine.synths[0].voices.length, 0)
})

test('instant taps survive pointer reuse, but panic still cancels them before playback', () => {
  const engine = new Engine(preset(), 24000)
  for (const note of [60, 64]) {
    engine.note(note, 0.8, 'pointer')
    engine.off('pointer')
  }
  assert.deepEqual(
    engine.synths[0].voices.map((v) => v.gate),
    [1200, 1200],
  )
  engine.silence()
  const left = new Float32Array(512)
  engine.render(left, new Float32Array(left.length))
  assert.ok(left.every((v) => v === 0))
})

test('sample keys transpose each voice independently and leave one-shot pads alone', () => {
  const song = preset()
  const engine = new Engine(song, 24000)
  const render = (n) => engine.render(new Float32Array(n), new Float32Array(n))
  engine.hit(2, 1)
  for (const note of [48, 60, 72]) engine.note(note, 1, String(note), Infinity, 2)
  render(240)
  assert.deepEqual(
    engine.hits.map((h) => h.position),
    [240, 120, 240, 480],
  )
  assert.ok(engine.synths.every((s) => s.voices.length === 0))
  engine.off('60')
  render(240)
  assert.deepEqual(
    engine.hits.map((h) => h.key?.note),
    [undefined, 48, 72],
  )
  engine.silence()
  Object.assign(song.tracks[2], { tune: 12, reverse: true, trim: 0.25, end: 0.75 })
  engine.note(48, 1, 'tap', Infinity, 2)
  engine.off('tap')
  render(240)
  const [hit] = engine.hits
  assert.equal(hit.position, hit.data.length * 0.75 - 1 - 240)
  render(1300)
  assert.equal(engine.hits.length, 0)
})

test('sample tracks sequence pitched chords alongside existing one-shot steps', () => {
  const song = preset()
  song.bpm = 120
  song.swing = 0
  const rows = song.patterns[0]
  for (const row of rows) row.fill(null)
  song.tracks[2].chromatic = true
  rows[2][0] = { ...makeStep(60), notes: [60, 67], gate: 0.5 }
  rows[3][0] = makeStep(48)
  const engine = new Engine(song, 24000)
  engine.start()
  engine.render(new Float32Array(120), new Float32Array(120))
  const [root, fifth, pad] = engine.hits
  assert.equal(root.key.gate, 1500)
  assert.ok(Math.abs(fifth.position / root.position - 2 ** (7 / 12)) < 1e-6)
  assert.equal(pad.position, 120)
  engine.render(new Float32Array(1700), new Float32Array(1700))
  assert.deepEqual(
    engine.hits.map((h) => h.track),
    [3],
  )
})

test('replacing a cropped clip stops only voices using its old buffer', () => {
  const song = preset()
  const engine = new Engine(song, 24000)
  song.tracks[2].sample = 21
  const original = engine.samples[0]
  engine.samples[21] = original
  engine.hit(2, 1)
  engine.hit(3, 1)
  engine.samples[21] = original.slice(100, 500)
  engine.sync(song)
  assert.deepEqual(
    engine.hits.map((h) => h.track),
    [3],
  )
  engine.hit(2, 1)
  assert.equal(engine.hits[1].data.length, 400)
  assert.equal(engine.samples[0], original)
})

test('a released voice ends and slow one-bar delay stays in bounds', () => {
  const song = preset()
  song.bpm = 50
  song.fx[2].a = 0
  const engine = new Engine(song, 24000)
  engine.note(60, 0.8, 'held')
  engine.render(new Float32Array(1000), new Float32Array(1000))
  engine.off('held')
  assert.equal(engine.synths[0].voices[0].gate, 1000)
  const left = new Float32Array(8000)
  engine.render(left, new Float32Array(8000))
  assert.equal(engine.synths[0].voices.length, 0)
  assert.ok(left.every(Number.isFinite))
})

test('a monitored early hit skips just its own trigger on the first pass', () => {
  const song = preset()
  for (const row of song.patterns[0]) row.fill(null)
  song.patterns[0][2][1] = makeStep()
  song.patterns[0][3][1] = makeStep()
  const engine = new Engine(song, 24000)
  engine.start()
  engine.advance()
  engine.hit(2, 1)
  engine.monitor(2, 0, 1)
  engine.advance()
  engine.trigger()
  assert.deepEqual(
    engine.hits.map((h) => h.track),
    [2, 3],
  )
  for (let i = 0; i < 16; i++) engine.advance()
  engine.trigger()
  assert.deepEqual(
    engine.hits.map((h) => h.track),
    [2, 3, 2, 3],
  )
})

test('bringing delay back after bypass does not echo the previous phrase', () => {
  const song = preset()
  song.bpm = 120
  for (const fx of song.fx) fx.on = false
  Object.assign(song.fx[2], { on: true, a: 2, b: 0, mix: 1 })
  const rack = new Rack(8000)
  const process = (input) => rack.process(input, input, song, 0, song.fx)
  for (let i = 0; i < 800; i++) process(Math.sin(i * 0.27))
  // Re-enable one delay period after wrapping back onto the old phrase.
  song.bypass = true
  for (let i = 800; i < rack.delayL.length + 4000; i++) process(0)
  song.bypass = false
  for (let i = 0; i < 4800; i++) {
    process(0)
    assert.ok(Math.abs(rack.left) < 1e-6)
  }
})

test('WAV has the requested length, ignores master level and respects track mutes', () => {
  const song = preset()
  song.volume = 0
  const audible = renderLoop(song, [], 24000)
  assert.ok(new Int16Array(audible, 44).some((v) => Math.abs(v) > 500))
  assert.equal(song.volume, 0)
  song.tracks.forEach((track) => (track.mute = true))
  const data = renderLoop(song, [], 24000)
  assert.equal(data.byteLength, 44 + 4 * Math.round((24000 * 240) / song.bpm))
  assert.equal(Buffer.from(data, 0, 4).toString(), 'RIFF')
  assert.ok(new Int16Array(data, 44).every((v) => v === 0))
})

test('both parts play, sustain through swing, bend independently and release', () => {
  const song = preset(),
    engine = new Engine(song, 24000)
  song.bpm = 120
  song.swing = 0.4
  const step = song.patterns[0][0][0]
  Object.assign(step, { gate: 2, bend: 12, bendStart: 0 })
  engine.start()
  const render = (n) => engine.render(new Float32Array(n), new Float32Array(n))
  render(3000)
  const [lead, bass] = engine.synths
  assert.equal(lead.voices[0].gate, 6000)
  assert.ok(Math.abs(lead.voices[0].glide - 6) < 0.1)
  assert.equal(bass.voices[0].glide, 0)
  render(3024)
  assert.equal(lead.voices[0].stage, 3)
  assert.notEqual(bass.voices[0].stage, 3)
})

test('random holds per step, and two LFOs sum multiple signed routes', async () => {
  const { lfo, lfoValue, Modulation } = await import('../src/modulation.ts')
  const random = lfo(0, 1, 3, 4),
    stepper = lfo(0, 0.5, 3, 5)
  assert.equal(lfoValue(random, 0.01), lfoValue(random, 0.12))
  assert.notEqual(lfoValue(random, 0.01), lfoValue(random, 0.13))
  random.smooth = stepper.smooth = 0
  stepper.steps[0] = 0.8
  stepper.routes.push({ slot: 10, amount: -1 })
  const m = new Modulation()
  m.update([random, stepper], 0, 1 / 3000)
  assert.ok(Math.abs(m.values[0] - lfoValue(random, 0) - 0.4) < 1e-6)
  assert.ok(Math.abs(m.values[10] + 0.4) < 1e-6)
})

test('chained grooves have four distinct bars and self-contained kits', async () => {
  const { firstArrangement, sampleIds } = await import('../src/model.ts')
  for (let i = firstArrangement; i < presets.length; i++) {
    const song = preset(i)
    assert.ok(song.chain)
    assert.equal(new Set(song.patterns.map((bar) => JSON.stringify(bar))).size, 4)
    for (const track of song.tracks.slice(2)) {
      assert.ok(sampleIds.includes(track.sample))
      assert.ok(track.sample < 20 || track.sample > 25, 'reserved clip ID')
    }
    for (const bar of song.patterns) {
      assert.equal(bar.length, 7)
      assert.ok(bar.every((row) => row.length === 16))
      assert.ok(bar[0].some(Boolean) && bar[1].some(Boolean))
    }
  }
})

const power = (data) => data.reduce((sum, x) => sum + x * x, 0) / data.length

test('Downstroke plays separate stereo takes, palm mutes soft hits and sustains hard ones', () => {
  const song = preset(presets.findIndex((p) => p.name === 'Ironclad'))
  song.bypass = true
  const engine = new Engine(song, 24000)
  const left = new Float32Array(7200),
    right = new Float32Array(left.length)
  engine.note(38, 0.65, 'muted')
  engine.render(left, right)
  assert.ok(power(left.subarray(0, 1200)) > 0.001)
  assert.ok(left.some((v, i) => Math.abs(v - right[i]) > 0.1))
  assert.ok(power(left.subarray(6000)) < 0.0001)
  engine.off('muted')
  engine.note(38, 0.96, 'open')
  engine.render(left, right)
  assert.ok(power(left.subarray(6000)) > 0.001)
})

test('Rift Hazard leaves a break before the kick and sub drop in C', () => {
  const song = preset(presets.findIndex((p) => p.name === 'Rift Hazard'))
  song.pattern = 1
  const engine = new Engine(song, 24000)
  const bar = Math.round((24000 * 240) / song.bpm)
  const data = new Float32Array(bar + 4800)
  engine.start()
  engine.render(data, new Float32Array(data.length))
  assert.equal(engine.pattern, 2)
  assert.ok(power(data.subarray(bar)) > 20 * power(data.subarray(bar - 3600, bar)))
  assert.ok(engine.synths[1].voices.some((v) => v.note === 29))
})

test('one-octave keys follow the selected loop and count the upper C', () => {
  const song = preset()
  song.chain = false
  song.pattern = 1
  song.patterns[1][0] = [makeStep(73), makeStep(84), makeStep(85)]
  song.patterns[1][1] = [makeStep(37), makeStep(38)]
  assert.equal(keyboardOctave(song, 0), 5)
  assert.equal(keyboardOctave(song, 1), 2)
  song.chain = true
  song.patterns[0][0] = Array(16).fill(makeStep(63))
  assert.equal(keyboardOctave(song, 0), 4)
})
