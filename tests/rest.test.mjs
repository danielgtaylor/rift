import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'
import { chorusModes, driveModes, makeStep, newBeat, preset, presets } from '../src/model.ts'

const rate = 8000
const size = 100

function keepAwake(e) {
  Object.defineProperty(e, 'resting', { value: false })
  for (const rack of e.racks) if (rack) rack.asleep = () => false
}
const furthest = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0)

// Renders blocks and checks what a resting engine hands out.
function render(e, seconds, stems, out = []) {
  let rested = 0
  for (let i = 0; i < seconds * rate; i += size) {
    const left = new Float32Array(size).fill(1),
      right = left.slice(),
      bus = new Float32Array(2 * size).fill(1)
    const { resting } = e
    const captured = e.render(left, right, stems, bus)
    out.push(...left, ...right)
    if (!resting) continue
    assert.equal(captured, 2 * size)
    rested += size / rate
    for (const data of [left, right, bus, ...(stems ?? [])]) assert.ok(data.every((v) => v === 0))
  }
  return { out, rested }
}

test('every demo comes to rest after Stop and after Pause', () => {
  for (const [i, { name }] of presets.entries()) {
    const e = new Engine(preset(i), rate)
    e.start()
    render(e, 1)
    if (i % 2) e.stop()
    else e.pause()
    assert.ok(render(e, 16).rested > 1, name)
    // The transport keeps it awake, even with nothing to play.
    e.resume()
    assert.equal(render(e, 0.1).rested, 0)
  }
})

test('a filter that changes its type while a note rings still comes to rest', () => {
  // From a type that uses every stage to one that leaves some of them alone.
  for (const [from, to] of [
    [1, 0],
    [7, 6],
  ]) {
    const song = newBeat()
    Object.assign(song.parts[0].filter, { on: true, type: from })
    song.patterns[0][0][0] = makeStep(45)
    const e = new Engine(song, rate)
    e.start()
    render(e, 0.1)
    assert.ok(e.synths[0].voices.length)
    const next = structuredClone(song)
    next.parts[0].filter.type = to
    e.sync(next)
    render(e, 0.1)
    e.stop()
    assert.ok(render(e, 16).rested > 1, `${from} to ${to}`)
  }
})

test('waking up after a long silence sounds as if nothing had slept', () => {
  function perform(effects, sleepy) {
    const song = newBeat()
    song.bpm = 117
    for (const part of song.parts) Object.assign(part.filter, { on: true, type: 1 })
    song.tracks.forEach(({ rack }, t) => {
      rack.fx.forEach((fx, i) => Object.assign(fx, { on: effects && i !== 3, mix: 0.6, b: 0.4 }))
      rack.fx[2].a = 4
      rack.driveMode = driveModes[t % 3]
      rack.chorusMode = chorusModes[t % 3]
      rack.glitchMode = ['Remix', 'Pump', 'Trance Gate'][t % 3]
    })
    song.patterns[0][1][2] = makeStep(40)
    const e = new Engine(song, rate)
    if (!sleepy) keepAwake(e)
    const stems = song.tracks.map(() => new Float32Array(2 * size))
    const out = []
    let rested = 0
    const slower = structuredClone(song)
    slower.bpm = 61
    for (const { rack } of slower.tracks) rack.fx[2].a = 0
    // Each of these follows a silence that is long enough to rest.
    for (const act of [
      () => e.note(45, 0.9, 'key', 0.2 * rate, 0),
      () => e.hit(2, 0.9),
      // The older sound in the delay lines is now within reach.
      () => (e.sync(slower), e.note(52, 0.9, 'key', 0.2 * rate, 1)),
      // Reverse plays back the last of the mix, which is silence.
      () => (e.punches.press(1), e.hit(3, 0.9)),
      () => (e.punches.press(-1), e.countIn(1, true)),
      () => e.pause(),
    ]) {
      act()
      rested += render(e, 11, stems, out).rested
    }
    return { out, rested }
  }
  for (const effects of [true, false]) {
    const expected = perform(effects, false),
      actual = perform(effects, true)
    assert.equal(expected.rested, 0)
    assert.ok(actual.rested > 5)
    assert.ok(expected.out.some((v) => Math.abs(v) > 0.1))
    assert.ok(furthest(expected.out, actual.out) < 1e-5)
  }
})

test('echoes keep fading while a low mix or a closed gate hides them', () => {
  for (const hide of [(fx) => (fx[2].mix = 0), (fx) => Object.assign(fx[4], { on: true, a: 0, b: 0, mix: 1 })]) {
    const [expected, actual] = [false, true].map((sleepy) => {
      const song = newBeat()
      const { rack } = song.tracks[2]
      rack.fx.forEach((fx, i) => (fx.on = i === 2))
      Object.assign(rack.fx[2], { a: 4, b: 1, mix: 1 })
      rack.glitchMode = 'Gate'
      const hidden = structuredClone(song)
      hide(hidden.tracks[2].rack.fx)
      const e = new Engine(hidden, rate)
      if (!sleepy) keepAwake(e)
      e.hit(2, 0.9)
      render(e, 4)
      e.sync(song)
      return render(e, 1).out
    })
    assert.ok(expected.some((v) => Math.abs(v) > 0.001), String(hide))
    assert.ok(furthest(expected, actual) < 1e-5, String(hide))
  }
})

test('Glitch replays the last echo of a delay without feedback', () => {
  const [expected, actual] = [false, true].map((sleepy) => {
    const song = newBeat()
    song.bpm = 120
    const { rack } = song.tracks[2]
    rack.fx.forEach((fx, i) => (fx.on = i === 2 || i === 4))
    Object.assign(rack.fx[2], { a: 0, b: 0, mix: 1 })
    Object.assign(rack.fx[4], { a: 3, b: 0.5, mix: 1 })
    rack.glitchMode = 'Remix'
    const e = new Engine(song, rate)
    if (!sleepy) keepAwake(e)
    e.hit(2, 0.9)
    // The echo comes after two seconds. From here on, only Glitch still has it.
    render(e, 2.4)
    return render(e, 1).out
  })
  assert.ok(expected.some((v) => Math.abs(v) > 0.1))
  assert.ok(furthest(expected, actual) < 1e-5)
})
