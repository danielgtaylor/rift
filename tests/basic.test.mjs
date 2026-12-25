import test from 'node:test'
import assert from 'node:assert/strict'
import {
  basicWave,
  fastSine,
  fastTanh,
  sineWave,
  triangleWave,
  sawWave,
  squareWave,
  pulseWave,
  morphWave,
  noiseWave,
} from '../src/basic.ts'
import { hasEffects, initPart, preset, shapes } from '../src/model.ts'
import { Synth } from '../src/synth.ts'

test('Init gives one dry sine and leaves the sequence, mixer and other sounds alone', () => {
  const song = preset()
  const before = structuredClone(song)
  initPart(song, 1)
  const part = song.parts[1]
  assert.equal(part.name, 'Init')
  assert.deepEqual(part.oscs.map((o) => o.on), [true, false])
  assert.equal(part.oscs[0].wave, sineWave)
  assert.ok(!part.filter.on && !part.lfos.some((l) => l.routes.length))
  assert.equal(hasEffects(song.tracks[1].rack), false)
  assert.deepEqual(song.tracks[1].aftertouch.routes, [])
  before.parts[1] = part
  before.tracks[1].rack = song.tracks[1].rack
  before.tracks[1].aftertouch = song.tracks[1].aftertouch
  assert.deepEqual(song, before)
})

test('Basic Morph reaches each clean shape and a narrow pulse stays centered', () => {
  const ids = [sineWave, triangleWave, sawWave, squareWave]
  assert.deepEqual(ids.map((id) => shapes[id]), ['Sine', 'Triangle', 'Saw', 'Square'])
  assert.deepEqual(ids.map((id) => basicWave(id, 0.125, 0, 0)), [Math.sin(Math.PI / 4), 0.5, 0.75, 1])
  let dc = 0
  for (let i = 0; i < 512; i++) {
    const x = i / 512
    ids.forEach((id, j) => {
      assert.equal(basicWave(morphWave, x, j / 3, 0, 1 / 512), basicWave(id, x, 0, 0, 1 / 512))
    })
    dc += basicWave(pulseWave, x, 0.3, 0, 1 / 512)
  }
  assert.ok(Math.abs(dc) < 1e-9)
})

test('the fast sine and tanh stay close to the real ones', () => {
  for (let x = -0.5; x <= 0.5; x += 0.0007) assert.ok(Math.abs(fastSine(x) - Math.sin(2 * Math.PI * x)) < 1e-8)
  for (let x = -12; x <= 12; x += 0.003) assert.ok(Math.abs(fastTanh(x) - Math.tanh(x)) < 1e-4)
  assert.ok(Math.abs(fastTanh(1e9) - 1) < 1e-4)
})

test('Noise goes from white to pink without using the synth filter or looping a pitched table', () => {
  function render(color) {
    const song = preset()
    initPart(song, 0)
    const p = song.parts[0]
    Object.assign(p.oscs[0], { wave: noiseWave, position: color })
    const s = new Synth(48000)
    s.note(69, 1, 'key', Infinity, 0, 0, 48000)
    s.control(p, song.tracks[0], 0, 48000, 0, 0)
    const left = new Float64Array(1),
      right = new Float64Array(1)
    return Float32Array.from({ length: 65536 }, () => {
      s.render(left, right, 1, p, 48000)
      return left[0]
    })
  }
  // Compare two frequency bands four octaves apart using differences of
  // adjacent block averages. White loses ~12 dB, pink has equal band energy.
  function energy(data, width) {
    let sum = 0
    for (let i = 0; i < data.length; i += 2 * width) {
      let diff = 0
      for (let j = i; j < i + width; j++) diff += data[j] - data[j + width]
      sum += diff * diff
    }
    return sum / width
  }
  const slope = (data) => 10 * Math.log10(energy(data, 64) / energy(data, 4))
  assert.ok(Math.abs(slope(render(0)) + 12) < 1)
  assert.ok(Math.abs(slope(render(1))) < 1)
})
