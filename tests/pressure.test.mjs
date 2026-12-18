import { pitchSlot, volumeSlot, filterSlot, effectSlots } from '../src/modulation.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { slideReading, pointerReading, trackpadReading, setResponse } from '../src/pressure.ts'
import { Engine } from '../src/engine.ts'
import { preset, sampleRoot } from '../src/model.ts'
import { Punch, punchNames } from '../src/punch.ts'

test('each finger slides up from its own strike without using contact size or affecting velocity', () => {
  const left = { x: 25, y: 150 }
  const right = { x: 100, y: 110 }
  assert.equal(slideReading(left, 145).value, 0)
  assert.equal(slideReading(left, 110).value, 0.47)
  assert.equal(slideReading(right, 110).value, 0)
  assert.equal(slideReading(left, 65).value, 1)
  assert.equal(slideReading(left, 155).value, 0)
  try {
    setResponse(1)
    const light = slideReading(left, 110).value
    setResponse(3)
    assert.ok(light > slideReading(left, 110).value)
    setResponse(0)
    assert.equal(slideReading(left, 70), undefined)
  } finally {
    setResponse(2)
  }
})

test('pen and trackpad pressure ignore default values and finger contact readings', () => {
  const mouse = { pointerType: 'mouse', pressure: 0.5, width: 1, height: 1 }
  assert.equal(pointerReading(mouse), undefined)
  assert.equal(pointerReading({ ...mouse, pointerType: 'touch' }), undefined)
  for (const width of [16, 42, 63, 84, 104, 125])
    assert.equal(pointerReading({ pointerType: 'touch', width, height: width, pressure: 1 }), undefined)
  assert.equal(pointerReading({ ...mouse, pointerType: 'pen', pressure: 0.86 }).source, 'Pen')
  assert.equal(trackpadReading(2.5, 2, 4).value, 0.25)
  assert.equal(trackpadReading(3).value, 1)
  assert.equal(trackpadReading(NaN), undefined)
  try {
    setResponse(0)
    assert.equal(pointerReading({ pointerType: 'pen', pressure: 0.86 }), undefined)
    assert.equal(trackpadReading(1.8), undefined)
  } finally {
    setResponse(2)
  }
})

test('aftertouch follows its own voice, including samples, without reopening released notes', () => {
  const song = preset()
  song.parts[0].lfos.forEach((l) => (l.on = false))
  for (const track of song.tracks) {
    track.aftertouch.routes = []
    track.aftertouch.routes.push(
      { slot: volumeSlot, amount: 1 },
      { slot: pitchSlot, amount: -1 },
      { slot: effectSlots[0], amount: 1 },
    )
  }
  song.tracks[0].aftertouch.routes.push({ slot: filterSlot, amount: -0.5 })
  const e = new Engine(song, 24000)
  e.samples[song.tracks[2].sample] = new Float32Array(24000).fill(0.2)
  e.note(60, 0.5, 'left')
  e.note(64, 0.6, 'right')
  e.note(60, 0.5, 'seq', 20000)
  e.note(sampleRoot, 0.6, 'sample', Infinity, 2)
  e.hit(2, 0.9)
  const [a, b, seq] = e.synths[0].voices
  const render = (n) => e.render(new Float32Array(n), new Float32Array(n))
  render(128)
  e.pressure('left', 0.95)
  e.pressure('sample', 0.25)
  e.pressure('pad', 0.55)
  e.pressure('seq', 1)
  render(8)
  assert.ok(a.expression.gain > 1 && a.expression.gain < 1.2)
  render(2048)
  assert.deepEqual([a.velocity, b.velocity, seq.velocity], [0.5, 0.6, 0.5])
  assert.ok(a.expression.gain > 1.94 && a.pitch < a.frequency)
  assert.equal(b.expression.gain, 1)
  assert.equal(seq.expression.gain, 1)
  assert.ok(Math.abs(e.hits[0].expression.gain - 1.25) < 0.01)
  assert.equal(e.hits[1].expression.gain, 1)
  assert.ok(e.mods[0].values[filterSlot] < -0.46)
  assert.ok(e.mods[2].values[effectSlots[0]] > 0.24)
  assert.equal(e.mods[1].values[effectSlots[0]], 0)
  e.off('left')
  e.off('sample')
  e.note(62, 0.4, 'left')
  e.pressure('left', 0.1)
  e.pressure('sample', 1)
  render(2048)
  assert.equal(a.expression.target, 0)
  assert.ok(e.mods[2].pressure < 0.01)
  assert.equal(e.synths[0].voices.at(-1).expression.target, 0.1)
  assert.ok(Math.abs(e.mods[0].pressure - 0.1) < 0.01)
})

test('Z smoothly mixes each ongoing effect without restarting the gesture or changing X and Y', () => {
  for (let i = 0; i < punchNames.length; i++) {
    const reference = new Punch(8000),
      live = new Punch(8000)
    for (const fx of [reference, live]) {
      for (let n = 0; n < 10000; n++) fx.process(Math.sin(n * 0.19), Math.sin(n * 0.08), 120)
      fx.press(i)
      fx.move(i, 0.36, -0.25)
    }
    let delta = 0
    for (let n = 0; n < 5000; n++) {
      const x = 0.37 * Math.sin(n * 0.26),
        y = 0.54 * Math.cos(n * 0.12)
      if (n === 256) live.setMix(i, 0.22)
      if (n === 500) live.setMix((i + 1) % 4, 1)
      if (n === 2600) live.setMix(i, 1)
      reference.process(x, y, 120)
      live.process(x, y, 120)
      if (n < 256) assert.equal(reference.left, live.left)
      if (n === 256) assert.ok(Math.abs(reference.left - live.left) < 0.01)
      if (n > 2200 && n < 2600) {
        // Gravity and Black Hole also route Z into their internal feedback or density.
        if (i !== 5 && i !== 7) assert.ok(Math.abs(live.left - (x * 0.78 + 0.22 * reference.left)) < 0.005)
        delta += Math.abs(reference.left - live.left)
      }
      if (n > 4800 && i !== 7) assert.ok(Math.abs(reference.right - live.right) < 0.005)
    }
    assert.ok(delta > 1)
    live.press(-1)
    live.process(0.23, 0.34, 120)
    assert.equal(live.left, 0.23)
  }
})
