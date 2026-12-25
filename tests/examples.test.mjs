import assert from 'node:assert/strict'
import test from 'node:test'
import { exampleAudio, ExamplePlayer, exampleRate, examples } from '../src/examples.ts'
import { sampleWav } from '../src/clip.ts'

const rms = (data) => Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length)
const changes = (data) => rms(data.map((x, i) => x - (data[i - 1] ?? 0)))

test('A/B examples are short, faded, repeatable and follow the output level including mute', () => {
  for (const topic of Object.keys(examples)) {
    for (const side of [0, 1]) {
      const clip = exampleAudio(topic, side, 1)
      assert.ok(clip.length > 0 && clip.length < 1.1 * exampleRate)
      assert.ok(clip.every((x) => Math.abs(x) <= 0.24))
      assert.ok(rms(clip) > 0.04)
      assert.ok(!clip[0] && !clip.at(-1))
      assert.ok(!exampleAudio(topic, side, 0).some(Boolean))
      assert.deepEqual(
        exampleAudio(topic, side, 0.5),
        clip.map((x) => x / 2),
      )
      assert.deepEqual(exampleAudio(topic, side, 1), clip)
    }
  }
})

test('the filter changes timbre at similar levels, and slow attack leaves the same sustain', () => {
  const [dark, bright] = [0, 1].map((side) => exampleAudio('Cutoff', side, 1))
  assert.ok(changes(bright) > 2 * changes(dark))
  assert.ok(Math.abs(rms(bright) - rms(dark)) < 0.003)
  const [smooth, ringing] = [0, 1].map((side) => exampleAudio('Resonance', side, 1))
  assert.ok(changes(ringing) > changes(smooth))
  assert.ok(Math.abs(rms(smooth) - rms(ringing)) < 0.003)
  const [quick, slow] = [0, 1].map((side) => exampleAudio('Attack', side, 1))
  assert.ok(rms(slow.slice(0, 1600)) < 0.2 * rms(quick.slice(0, 1600)))
  assert.deepEqual(quick.slice(0.6 * exampleRate), slow.slice(0.6 * exampleRate))
})

test('the wet example adds decaying echoes without changing the dry sound', () => {
  const dry = exampleAudio('FX mix', 0, 1)
  const wet = exampleAudio('FX mix', 1, 1)
  assert.deepEqual(wet.slice(0, dry.length), dry)
  const distance = 0.36 * exampleRate
  for (const [i, gain] of [
    [1, 0.75],
    [2, 0.375],
  ]) {
    const tap = wet.slice(i * distance, i * distance + dry.length)
    assert.ok(Math.abs(rms(tap) / rms(dry) - gain) < 0.001)
  }
})

test('preview only plays on request, replaces a pending play, and releases media on stop, end or error', async () => {
  const players = []
  const finished = []
  const player = new ExamplePlayer(() => {
    const media = {
      paused: true,
      play() {
        this.paused = false
        return new Promise((_, reject) => {
          this.reject = reject
        })
      },
      pause() {
        this.paused = true
      },
      removeAttribute(key) {
        delete this[key]
      },
      load() {
        this.released = true
      },
    }
    players.push(media)
    return media
  })
  const start = (side) =>
    player.play(sampleWav(exampleAudio('Attack', side, 1), exampleRate), (error) => finished.push(error))
  assert.equal(players.length, 0)
  start(0)
  const late = players[0].onended
  start(1)
  players[0].reject(Error('late rejection'))
  await Promise.resolve()
  late()
  assert.deepEqual(finished, [])
  assert.equal(players[1].paused, false)
  player.stop()
  player.stop()
  assert.deepEqual(finished, [])
  start(0)
  players[2].onended()
  start(1)
  players[3].reject(Error('media blocked'))
  await Promise.resolve()
  assert.deepEqual(finished, [false, true])
  assert.ok(players.every((m) => m.paused && m.released && !m.src && !m.onerror && !m.onended))
})
