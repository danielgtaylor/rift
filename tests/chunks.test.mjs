import test from 'node:test'
import assert from 'node:assert/strict'
import '../src/instruments.ts'
import { Engine } from '../src/engine.ts'
import { Synth } from '../src/synth.ts'
import { banks, wave, waveBank } from '../src/sound.ts'
import {
  celloWave,
  chorusModes,
  driveModes,
  guitarWave,
  initPart,
  jpWave,
  makeStep,
  newBeat,
  pianoWave,
} from '../src/model.ts'
import { morphWave, noiseWave, pulseWave, sineWave, toTurns, turn } from '../src/basic.ts'

const rate = 16000

// Swung steps, repeats and arps at a tempo where hardly anything falls on a
// whole frame, let alone on a multiple of 16.
function busySong() {
  const song = newBeat()
  Object.assign(song, { bpm: 117, swing: 0.3 })
  for (const part of song.parts) for (const lfo of part.lfos) lfo.on = false
  Object.assign(song.parts[0], { mode: 'Legato', glide: 0.05 })
  const [lead, bass, kick, snare, , , keys] = song.patterns[0]
  lead[0] = makeStep(60)
  lead[1] = makeStep(63)
  lead[2] = { ...makeStep(67), bend: 3 }
  lead[4] = { ...makeStep(55), repeats: 3, gate: 0.5 }
  Object.assign(song.tracks[1].arp, { on: true, rate: 4, octaves: 2 })
  bass[1] = { ...makeStep(36), notes: [36, 43], gate: 3.3 }
  bass[6] = { ...makeStep(38), repeats: 2, gate: 0.9 }
  kick[0] = kick[4] = makeStep()
  snare[3] = { ...makeStep(), repeats: 4 }
  keys[2] = { ...makeStep(64), gate: 1.7 }
  song.tracks[5].chromatic = true
  Object.assign(song.tracks[5].arp, { on: true, rate: 5 })
  return song
}

// Count in, play a bar and join in with live keys, asking for `size` frames at
// a time. Lists what starts and ends when, and every sounding note as it goes.
function perform(size) {
  const song = busySong()
  const e = new Engine(song, rate)
  let now = 0
  const steps = [],
    events = [],
    state = []
  const log = (...event) => events.push([Math.round((e.beat * 60 * rate) / song.bpm), ...event])
  e.onStep = (step, _, mask, frame) => steps.push([now + frame, step, mask])
  e.onCount = (_, beats) => log('click', beats)
  for (const [name, describe] of [
    ['strike', (note, velocity, id) => [note, velocity, id]],
    ['hit', (track) => [track]],
    ['drop', (run) => [run.track]],
  ]) {
    const act = e[name]
    e[name] = (...args) => {
      log(name, ...describe(...args))
      return act.apply(e, args)
    }
  }
  const live = {
    0: () => e.countIn(1, true),
    800: () => e.note(57, 0.8, 'held', Infinity, 6),
    34000: () => e.note(48, 0.8, 'arp', Infinity, 5),
    35200: () => e.note(55, 0.7, 'arp2', Infinity, 5),
    42000: () => e.off('arp'),
    42400: () => e.off('held'),
    44000: () => e.off('arp2'),
  }
  for (; now < 68000; now += size) {
    live[now]?.()
    e.render(new Float32Array(size), new Float32Array(size))
    if ((now + size) % 400) continue
    state.push({
      click: e.click,
      arps: [...e.arpSteps],
      voices: e.synths.map((s) => s.voices.map((v) => [v.note, v.age, v.gate, v.stage, v.progress])),
      hits: e.hits.map((h) => [h.track, h.age, h.cut, h.key?.gate]),
    })
  }
  return { steps, events, state }
}

test('steps, repeats, arps, count-in clicks and live keys land on their exact frame inside a block', () => {
  // One frame per call leaves nothing to skip, so it shows where all belongs.
  const expected = perform(1)
  const beat = (60 * rate) / 117
  assert.deepEqual(
    expected.events.filter(([, name]) => name === 'click').map(([frame]) => frame),
    [0, 1, 2, 3, 4].map((n) => Math.ceil(n * beat)),
  )
  assert.deepEqual(
    expected.steps.slice(0, 4).map(([frame]) => frame - Math.ceil(4 * beat)),
    [0, 0.325, 0.5, 0.825].map((n) => Math.ceil(n * beat)),
  )
  for (const name of ['strike', 'hit', 'drop']) {
    const offsets = expected.events.filter((e) => e[1] === name).map(([frame]) => frame % 16)
    assert.ok(new Set(offsets).size > 3, name)
  }
  for (const size of [100, 400]) assert.deepEqual(perform(size), expected)
})

test('every kind of wave and effect sounds the same in chunks as one frame at a time', () => {
  function play(waves, single) {
    const song = busySong()
    song.parts.forEach((part, i) =>
      part.oscs.forEach((osc, o) =>
        Object.assign(osc, { on: true, wave: waves[2 * i + o], voices: 3, position: 0.6, warp: 0.4 }),
      ),
    )
    song.tracks.forEach(({ rack }, t) => {
      for (const fx of rack.fx) fx.on = true
      rack.fx[2].a = 6 // The shortest delay
      rack.driveMode = driveModes[t % 3]
      rack.chorusMode = chorusModes[t % 3]
    })
    const e = new Engine(song, rate)
    assert.equal(typeof e.quiet, 'function')
    if (single) e.quiet = () => 1
    e.start()
    const left = new Float32Array(6000),
      right = left.slice()
    e.render(left, right)
    return [...left, ...right]
  }
  for (const waves of [
    [0, 8, 9, 12],
    [13, 14, 15, 16],
    [guitarWave, pianoWave, celloWave, jpWave],
    [sineWave, pulseWave, noiseWave, morphWave],
  ]) {
    const expected = play(waves, true)
    assert.ok(Math.max(...expected) > 0.1)
    play(waves, false).forEach((x, i) => assert.ok(Math.abs(x - expected[i]) < 1e-6, `${waves} at ${i}`))
  }
})

const plainWaves = [0, 1, 7, 10, 11, 16, 17, 19]
function hold(id, position = 0.37) {
  const song = newBeat()
  initPart(song, 0)
  const part = song.parts[0]
  Object.assign(part.oscs[0], { wave: id, position, warp: 0.6, voices: 1 })
  part.filter.on = false
  part.env.sustain = 1
  const synth = new Synth(rate)
  synth.note(57, 1, 'key', Infinity, 0, 0, rate)
  synth.control(part, song.tracks[0], 0, rate, 0, 0)
  const left = new Float64Array(16)
  const render = () => synth.render(left, left.slice(), 16, part, rate)
  while (synth.voices[0].stage === 0) render()
  return { synth, left, render }
}

test('a held note plays exactly the wave the editor draws', () => {
  for (const id of plainWaves) {
    waveBank(id)
    const { synth, left, render } = hold(id)
    const [voice] = synth.voices
    const [phase] = voice.phases
    const gain = 0.23 * synth.levels[0] * synth.volL
    render()
    assert.ok(Math.max(...left.map(Math.abs)) > 0.01, id + ' is silent')
    left.forEach((y, i) => {
      // Phases are rounded to 32 bits within a chunk.
      const x = (toTurns(phase) + i * toTurns(synth.increment[0] * voice.pitch)) / turn
      const drawn = wave(id, x, synth.positions[0], synth.warp[0])
      assert.ok(Math.abs(y - gain * drawn) < 1e-7, id + ' at ' + i)
    })
  }
})

test('FM Bell and FM Tine follow their formula from the strike on', () => {
  const formulas = {
    8: (t, s) => Math.sin(t + (0.13 + 4.6) * Math.exp(-s * (1.5 + 0.6 * 7)) * Math.sin(t * 3.51)),
    12: (t, s) => Math.sin(t + (0.09 + 3.7) * Math.exp(-s * (5 + 0.6 * 17)) * Math.sin(2 * t)),
  }
  for (const id of [8, 12]) {
    const { synth, left, render } = hold(id, 1)
    const [voice] = synth.voices
    const gain = 0.23 * synth.levels[0] * synth.volL
    for (let chunk = 0; chunk < 200; chunk++) {
      const { age } = voice
      render()
      left.forEach((y, i) => {
        const t = 2 * Math.PI * (age + i) * synth.increment[0] * voice.pitch
        assert.ok(Math.abs(y - gain * formulas[id](t, (age + i) / rate)) < 1e-6, id + ' at ' + (age + i))
      })
    }
  }
})

test('rounded phases never add up to a drift', () => {
  for (const id of [0, 8, jpWave]) {
    waveBank(id)
    const { synth, render } = hold(id)
    const [voice] = synth.voices
    const { age } = voice,
      [phase] = voice.phases
    for (let i = 0; i < 10000; i++) render()
    const exact = phase + (voice.age - age) * synth.increment[0] * voice.pitch
    assert.ok(Math.abs(voice.phases[0] - exact) < 1e-8, id + ' drifted')
  }
})

test('a synth stays silent without its wave bank and never builds one', () => {
  for (const id of plainWaves) {
    delete banks[id]
    const { left, render } = hold(id)
    render()
    assert.ok(left.every((y) => y === 0))
    assert.equal(banks[id], undefined)
  }
})
