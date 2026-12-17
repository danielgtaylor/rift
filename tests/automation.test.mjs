import test from 'node:test'
import assert from 'node:assert/strict'
import { NoteTake, PunchTake, punchAt } from '../src/automation.ts'
import { Engine } from '../src/engine.ts'
import { emptyPattern, makeStep, preset, upgradeSong } from '../src/model.ts'
import { volumeSlot, effectSlots, pitchSlot, vibratoSlot } from '../src/modulation.ts'

function blank() {
  const song = preset()
  Object.assign(song, { bpm: 120, swing: 0, pattern: 0, chain: false })
  song.patterns = song.patterns.map(emptyPattern)
  delete song.punches
  return song
}
const render = (e, frames) => e.render(new Float32Array(frames), new Float32Array(frames))

test('aftertouch stays with each chord tone, scales with the gate and drives sample and synth racks', () => {
  const song = blank()
  const step = { ...makeStep(60, 0.45), notes: [60, 64] }
  const take = new NoteTake(step, 0, 1000)
  take.pressure(0, 1000, 0.8)
  take.pressure(1, 1000, 0.2)
  take.pressure(0, 1120, 0)
  take.pressure(1, 1120, 0.6)
  take.finish(song, 1250)
  assert.equal(step.gate, 2)
  step.gate = 4
  song.tracks[2].chromatic = true
  for (const t of [0, 2]) {
    song.patterns[0][t][0] = structuredClone(step)
    song.tracks[t].aftertouch.routes = [
      { slot: volumeSlot, amount: 1 },
      { slot: effectSlots[0], amount: 1 },
    ]
  }
  const e = new Engine(upgradeSong(structuredClone(song)), 16000)
  e.samples[song.tracks[2].sample] = new Float32Array(16000).fill(0.3)
  e.start()
  render(e, 3000)
  for (const voices of [e.synths[0].voices, e.hits]) {
    assert.deepEqual(
      voices.map((v) => v.expression.target),
      [0.8, 0.2],
    )
    assert.equal(voices[0].velocity, 0.45)
  }
  render(e, 2600)
  for (const voices of [e.synths[0].voices, e.hits]) {
    assert.deepEqual(
      voices.map((v) => v.expression.target),
      [0, 0.6],
    )
    assert.ok(voices[1].expression.gain > 1.59)
  }
  for (const i of [0, 2]) assert.ok(Math.abs(e.mods[i].values[effectSlots[0]] - 0.6) < 0.001)
  render(e, 4000)
  for (const i of [0, 2]) assert.ok(e.mods[i].pressure < 0.001)
})

test('sequenced pitch and vibrato pressure combine with the programmed bend', () => {
  const song = blank()
  const note = { ...makeStep(), gate: 4, aftertouch: [[[0, 1]]] }
  song.patterns[0][0][0] = note
  song.patterns[0][1][0] = { ...note, bend: 4, bendStart: 0 }
  song.tracks[0].aftertouch.routes = [{ slot: pitchSlot, amount: 1 }]
  song.tracks[1].aftertouch.routes = [{ slot: vibratoSlot, amount: 1 }]
  const e = new Engine(song, 16000)
  e.start()
  render(e, 3600)
  const [lead, bass] = e.synths.map((s) => s.voices[0])
  const pitch = (v) => 12 * Math.log2(v.pitch / v.frequency)
  assert.ok(Math.abs(pitch(lead) - 2) < 0.01)
  assert.ok(bass.glide > 1 && pitch(bass) > bass.glide + 0.6)
})

const point = (at, index = 4) => ({ at, index, x: 0, y: 0, mix: 0.4, press: true })

test('Punch overdubs preserve earlier and later automation and a live press takes priority', () => {
  const song = blank()
  const first = new PunchTake(0, point(0.25))
  first.move({ at: 0.6, index: 4, x: 0.7, y: -0.5, mix: 0.8 })
  first.finish(song, 4)
  new PunchTake(0, point(2, 8)).finish(song, 3)
  const lane = song.punches[0]
  assert.deepEqual(
    [0, 0.25, 1, 2, 3, 4].map((t) => punchAt(lane, t)?.index),
    [undefined, 4, 4, 8, 4, -1],
  )
  const e = new Engine(song, 16000)
  e.start()
  render(e, 300)
  assert.equal(e.output.punch.index, -1)
  render(e, 500)
  assert.equal(e.output.punch.index, 4)
  e.sync(structuredClone(song))
  render(e, 800)
  assert.deepEqual(e.punches.current, lane[1])
  assert.equal(e.output.punch.targetMix, 0.8)
  e.punches.press(1)
  render(e, 3000)
  assert.equal(e.output.punch.index, 1)
  e.punches.press(-1)
  render(e, 128)
  assert.equal(e.output.punch.index, 8)
  e.pause()
  assert.equal(e.output.punch.index, -1)
  e.resume()
  render(e, 1600)
  assert.equal(e.output.punch.index, 4)
  render(e, 2200)
  assert.equal(e.output.punch.index, -1)
})

test('a held Tape Stop continues across chained patterns and releases inside the next swung step', () => {
  const song = blank()
  song.chain = true
  song.swing = 0.5
  new PunchTake(0, point(15, 3)).finish(song, 16)
  new PunchTake(1, { ...point(0, 3), press: false }).finish(song, 0.5)
  const e = new Engine(song, 16000)
  e.start()
  render(e, 31500)
  e.sync(structuredClone(song))
  render(e, 400)
  const age = e.output.punch.age
  assert.ok(age > 850)
  render(e, 1350)
  assert.equal(e.pattern, 1)
  assert.equal(e.output.punch.age, age + 1350)
  render(e, 400)
  assert.equal(e.output.punch.index, -1)
})
