import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'
import { arpPool, arpTone, makeArp } from '../src/arp.ts'
import { newBeat, initPart, jpWave, makeStep, upgradeSong } from '../src/model.ts'

const rate = 16000
const render = (e, frames) => {
  const left = new Float32Array(frames)
  e.render(left, new Float32Array(frames))
  return left
}
const voice = (e) => e.synths[0].voices.at(-1)

test('arp order, octave limits and deterministic random preserve the original chord', () => {
  const notes = [64, 60, 67]
  const sequence = (order, octaves = 1) => {
    const arp = { ...makeArp(), order, octaves }
    const pool = arpPool(arp, notes)
    return Array.from({ length: 6 }, (_, i) => arpTone(arp, pool, i).note)
  }
  assert.deepEqual(sequence(0, 2), [60, 64, 67, 72, 76, 79])
  assert.deepEqual(sequence(1), [67, 64, 60, 67, 64, 60])
  assert.deepEqual(sequence(2), [60, 64, 67, 64, 60, 64])
  assert.deepEqual(sequence(3), [...notes, ...notes])
  assert.deepEqual(sequence(4), sequence(4))
  assert.deepEqual(arpPool({ ...makeArp(), octaves: 4 }, [120]), [{ note: 120, source: 0 }])
})

test('live arp plays while stopped, follows pressure, latches and releases on panic or mode change', () => {
  const song = newBeat()
  for (const t of [0, 6]) Object.assign(song.tracks[t].arp, { on: true, latch: true })
  const engine = new Engine(song, rate)
  engine.note(64, 0.45, 'high')
  engine.note(60, 0.91, 'low')
  engine.pressure('high', 0.8)
  render(engine, 2000)
  assert.equal(voice(engine).note, 60)
  render(engine, 128)
  assert.equal(voice(engine).note, 64)
  assert.equal(voice(engine).velocity, 0.45)
  assert.ok(voice(engine).expression.pressure > 0.4)
  engine.off('high')
  engine.off('low')
  render(engine, 2000)
  assert.equal(voice(engine).note, 60)
  engine.note(71, 0.75, 'next')
  render(engine, 16)
  assert.deepEqual(engine.latched(0), [71])
  engine.silence()
  render(engine, 2200)
  assert.equal(engine.arpSteps[0], -1)
  engine.note(52, 0.5, 'sample', Infinity, 6)
  render(engine, 16)
  assert.equal(engine.hits[0].key.note, 52)
  engine.off('sample')
  song.tracks[6].chromatic = false
  engine.sync(song)
  render(engine, 2200)
  assert.equal(engine.arpSteps[6], -1)
  assert.equal(engine.hits.length, 0)
})

test('sequenced arps carry bends and pressure through rests, respect swing and stop on mute', () => {
  const song = newBeat()
  song.swing = 0.2
  const chord = {
    ...makeStep(60),
    notes: [60, 64],
    gate: 8,
    bend: 12,
    bendStart: 0,
    aftertouch: [null, [[0.2, 1]]],
  }
  song.patterns[0][0][0] = chord
  song.tracks[0].arp.on = true
  song.tracks[0].arp.rhythm[1] = 0
  const e = new Engine(song, rate)
  e.start()
  render(e, 2400)
  assert.equal(e.arpSteps[0], 0)
  render(e, 1600)
  assert.equal(e.arpSteps[0], 1)
  render(e, 128)
  assert.equal(voice(e).note, 64)
  assert.ok(voice(e).expression.pressure > 0.4)
  assert.ok(voice(e).pitch > voice(e).frequency)
  song.tracks[0].mute = true
  e.sync(song)
  render(e, 4000)
  assert.equal(e.arpSteps[0], -1)
  assert.deepEqual(chord.notes, [60, 64])
})

test('legato keeps envelope and phase, slides in pitch and returns to a held key', () => {
  const song = newBeat()
  initPart(song, 0)
  Object.assign(song.parts[0], { mode: 'Legato', glide: 0.1 })
  const e = new Engine(song, rate)
  e.note(57, 0.8, 'low')
  render(e, 500)
  const original = voice(e)
  e.note(69, 0.8, 'high')
  assert.equal(voice(e).level, original.level)
  assert.equal(voice(e).phases, original.phases)
  render(e, 800)
  assert.ok(Math.abs(voice(e).pitch / original.pitch - Math.SQRT2) < 0.02)
  e.off('high')
  assert.equal(voice(e).note, 57)
  e.off('low')
  render(e, 2000)
  assert.equal(e.synths[0].voices.length, 0)
})

test('old tracks load with arp off, JP and the resonant filters stay finite at extreme settings', () => {
  const old = newBeat()
  delete old.tracks[0].arp
  const song = upgradeSong(old)
  assert.equal(song.tracks[0].arp.on, false)
  initPart(song, 0)
  const p = song.parts[0]
  Object.assign(p.oscs[0], { wave: jpWave, position: 0.9, warp: 1, detune: 1 })
  const e = new Engine(song, rate)
  e.note(60, 1, 'key')
  for (const type of [5, 6, 7]) {
    Object.assign(p.filter, { on: true, type, resonance: 1, drive: 1 })
    for (const cutoff of [30, 400, 18000]) {
      p.filter.cutoff = cutoff
      const block = render(e, 3200)
      assert.ok(block.every(Number.isFinite))
      assert.ok(block.some((v) => Math.abs(v) > 0.001))
    }
  }
})

test('toggling arp reroutes a held chord and pause freezes a long sequenced arp', () => {
  const song = newBeat()
  const e = new Engine(song, rate)
  e.note(60, 0.7, 'a')
  e.note(67, 0.8, 'b')
  render(e, 128)
  const next = structuredClone(song)
  next.tracks[0].arp.on = true
  e.sync(next)
  render(e, 2016)
  assert.equal(voice(e).note, 67)
  e.sync(song)
  render(e, 16)
  assert.deepEqual(
    e.synths[0].voices.filter((v) => v.gate === Infinity).map((v) => v.note),
    [60, 67],
  )
  e.off('a')
  e.off('b')
  next.patterns[0][0][0] = { ...makeStep(), notes: [60, 64, 67], gate: 16 }
  e.sync(next)
  e.start()
  render(e, 1000)
  e.pause()
  render(e, 3400)
  assert.equal(e.arpSteps[0], -1)
  e.resume()
  render(e, 1100)
  assert.equal(voice(e).note, 64)
})

test('trance gate uses drawn levels and Pump recovers between beats', async () => {
  const { Glitch } = await import('../src/glitch.ts')
  const gate = new Glitch(rate)
  const pattern = Array(16).fill(0)
  pattern[1] = 0.65
  const tick = (beat, mode) => {
    for (let i = 0; i < 400; i++) gate.process(1, 1, beat, 120, { mix: 1, a: 5, b: 1 }, mode, pattern)
    return gate.left
  }
  assert.ok(tick(0, 'Trance Gate') < 0.01)
  assert.ok(Math.abs(tick(0.25, 'Trance Gate') - 0.65) < 0.01)
  assert.ok(tick(0, 'Pump') < 0.01)
  assert.ok(tick(0.24, 'Pump') > 0.98)
})
