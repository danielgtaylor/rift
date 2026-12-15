import test from 'node:test'
import assert from 'node:assert/strict'
import { preset, sampleRoot, upgradeSong } from '../src/model.ts'
import { Engine } from '../src/engine.ts'
import { Glitch } from '../src/glitch.ts'
import { Punch } from '../src/punch.ts'
import { screenTilt, deflection } from '../src/motion.ts'

test('tilt uses screen axes, a steady centre and the short path around ±180°', () => {
  for (const [angle, left, forward] of [
    [0, [0, -20], [-20, 0]],
    [90, [-20, 0], [0, 20]],
    [-90, [20, 0], [0, -20]],
    [180, [0, 20], [20, 0]],
  ]) {
    const a = screenTilt(...left, angle),
      b = screenTilt(...forward, angle)
    assert.ok(Math.abs(a.roll + 20) < 1e-6 && Math.abs(a.lean) < 1e-6)
    assert.ok(Math.abs(b.lean + 20) < 1e-6 && Math.abs(b.roll) < 1e-6)
  }
  assert.equal(deflection(1.9), 0)
  assert.equal(deflection(24), 1)
  assert.equal(deflection(-24), -1)
  assert.equal(deflection(-349), 0.5)
})

test('tilt bends held synth and chromatic sample keys without bending the sequence', () => {
  const song = preset()
  song.tracks[2].chromatic = true
  const e = new Engine(song, 24000)
  e.samples[song.tracks[2].sample] = new Float32Array(24000)
  for (const track of [0, 2]) {
    e.note(sampleRoot, 0.7, 'seq', 12000, track)
    e.note(sampleRoot, 0.7, 'finger', Infinity, track)
  }
  e.tilt = 12
  const play = () => e.render(new Float32Array(2048), new Float32Array(2048))
  play()
  const [backing, live] = e.synths[0].voices
  assert.equal(backing.pitch, backing.frequency)
  assert.ok(live.pitch / live.frequency > 1.99)
  assert.equal(e.hits[0].position, 2048)
  // Measure after the small smoothing ramp has settled.
  const start = e.hits[1].position
  play()
  assert.equal(e.hits[0].position, 4096)
  assert.ok(Math.abs(e.hits[1].position - start - 4096) < 2)
  e.off('finger')
  e.tilt = 0
  play()
  assert.equal(backing.pitch, backing.frequency)
})

test('glitch phrases evolve, render repeatably and clear history on reset', () => {
  const song = preset()
  delete song.glitchMode
  const fx = song.fx[4]
  fx.on = true
  assert.equal(upgradeSong(song).glitchMode, 'Gate')
  function phrase(mode) {
    const g = new Glitch(8000),
      cuts = []
    for (let i = 0; i < 16000; i++) {
      g.process(Math.sin(i * 0.1), 0, i / 4000, 120, fx, mode)
      if (i % 1000 === 0) cuts.push(g.cut)
      assert.ok(Number.isFinite(g.left + g.right))
    }
    g.reset()
    for (let i = 0; i < 8000; i++) {
      g.process(0, 0, i / 4000, 120, fx, mode)
      assert.equal(Math.abs(g.left) + Math.abs(g.right), 0)
    }
    return cuts
  }
  const remix = phrase('Remix')
  assert.equal(new Set(remix).size, 7)
  assert.notDeepEqual(remix.slice(0, 8), remix.slice(8))
  assert.deepEqual(phrase('Remix'), remix)
  assert.ok(!phrase('Shred').includes('Chirp'))
  assert.ok(phrase('Arcade').filter((c) => c === 'Chirp').length > 2)
})

test('each Punch FX responds to both axes and releases to the dry input', () => {
  function gesture(index, x, y) {
    const fx = new Punch(8000)
    for (let i = 0; i < 24000; i++) fx.process(Math.sin(i * 0.17), 0, 120)
    fx.press(index)
    const out = new Float32Array(10000)
    for (let i = 0; i < out.length; i++) {
      if (i === 100) fx.move(index, x, y)
      fx.process(Math.sin(i * 0.13), 0, 120)
      out[i] = fx.left
    }
    assert.ok(out.every(Number.isFinite))
    fx.press(-1)
    fx.move(index, 1, 1)
    fx.process(0.32, 0.8, 120)
    assert.equal(fx.left, 0.32)
    return out
  }
  for (let i = 0; i < 4; i++) {
    const center = gesture(i, 0, 0)
    for (const values of [
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const moved = gesture(i, ...values)
      assert.ok(
        center.some((n, j) => Math.abs(n - moved[j]) > 0.005),
        'pad ' + i + ' at ' + values,
      )
    }
  }
})
