import { Onset, padSamples, previewDuration, previewTime, suggestTrim, sampleWav } from '../src/clip.ts'
import { wavHeader } from '../src/wav.ts'
import { recordPosition } from '../src/step-entry.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'
import { newBeat, defaultVolume } from '../src/model.ts'

const rate = 16000
function render(engine, frames) {
  const monitor = new Float32Array(frames)
  const bus = new Float32Array(frames * 2)
  const size = engine.render(monitor, new Float32Array(frames), undefined, bus)
  return { monitor, take: bus.subarray(0, size) }
}

test('one bar counts in to the exact frame, without printing a click', () => {
  const song = newBeat()
  song.bpm = 137
  song.pattern = 2
  const e = new Engine(song, rate)
  const count = []
  e.onCount = (id, n) => count.push([id, n])
  e.metro = true
  e.countIn(7, true)
  const bar = Math.ceil((rate * 240) / song.bpm)
  const pre = render(e, bar - 17)
  assert.equal(pre.take.length, 0)
  assert.equal(e.playing, false)
  for (let i = 0; i < 4; i++) {
    const start = Math.floor((bar * i) / 4)
    assert.ok(pre.monitor.subarray(start, start + 128).some((v) => Math.abs(v) > 0.1))
  }
  let first
  e.onStep = (step, pattern, mask, frame) => {
    first = [step, pattern, frame]
  }
  const { monitor, take } = render(e, 128)
  assert.deepEqual(
    count,
    [4, 3, 2, 1, 0].map((n) => [7, n]),
  )
  assert.deepEqual(first, [0, 2, 17])
  assert.equal(take.length, 2 * (128 - 17))
  assert.ok(monitor.some(Boolean))
  assert.ok(!take.some(Boolean))
})

test('cancel prevents a delayed start, and counting into Live mix leaves the loop stopped', () => {
  const e = new Engine(newBeat(), rate)
  e.countIn(1, true)
  render(e, 200)
  e.cancelCount()
  assert.ok(!render(e, rate * 2).monitor.some(Boolean))
  assert.equal(e.playing, false)
  e.countIn(2, false)
  const { take } = render(e, rate * 2 + 10)
  assert.equal(take.length, 20)
  assert.ok(!take.some(Boolean))
  assert.equal(e.playing, false)
})

test('muting the monitor preserves the post-Punch recording level', () => {
  const song = newBeat()
  song.volume = 0
  const e = new Engine(song, rate)
  e.punches.press(2)
  e.hit(2, 1)
  const { monitor, take } = render(e, 512)
  assert.ok(!monitor.some(Boolean))
  assert.ok(take.some((v) => Math.abs(v) > 0.1))
  assert.equal(take.at(-1), Math.fround(Math.tanh(defaultVolume * 1.42 * e.output.right)))
  song.volume = 1
  const next = render(e, 128)
  assert.ok(next.monitor.some(Boolean))
  assert.equal(next.take.at(-2), Math.fround(Math.tanh(defaultVolume * 1.42 * e.output.left)))
})

test('armed capture keeps a short stereo lead-in and suggests reversible playback handles', () => {
  const detector = new Onset(1000)
  const pre = new Int16Array(40)
  for (let i = 0; i < 500; i++) assert.equal(detector.listen(0, 0, pre), -1)
  detector.listen(-0.0005, 0, pre)
  assert.equal(detector.listen(0, 0.1, pre), 40)
  assert.equal(pre[38], -16)
  const data = new Float32Array(1000)
  assert.equal(suggestTrim(data, 1000), undefined)
  data.fill(0.2, 200, 640)
  assert.deepEqual(suggestTrim(data, 1000), { trim: 0.194, end: 0.7 })
  assert.equal(data.length, 1000)
})

test('WAV keeps the chosen range, reverse and original sample level', async () => {
  const data = Float32Array.from([0, 0.2, -0.5, 0])
  const bytes = Buffer.from(await sampleWav(data, 48000, 0.25, 0.75, true).arrayBuffer())
  assert.equal(bytes.readUInt16LE(22), 1)
  assert.equal(bytes.readUInt32LE(24), 48000)
  assert.equal(bytes.readUInt32LE(40), 4)
  assert.equal(bytes.readInt16LE(44), Math.round(-0.5 * 32767))
  assert.equal(bytes.readInt16LE(46), Math.round(0.2 * 32767))
})

test('review follows the emitted frames when trim switches between 678 and 692 ms', () => {
  const hz = 48000
  const data = new Float32Array(692 * 48)
  data.fill(0.5, 20 * 48)
  const { trim, end } = suggestTrim(data, hz)
  const trimmed = previewDuration(sampleWav(data, hz, trim, end), hz, 1)
  const full = previewDuration(sampleWav(data, hz), hz, 1)
  assert.equal(trimmed, 0.678)
  assert.equal(full, 0.692)
  assert.equal(previewTime(0, trimmed), '0 ms')
  assert.equal(previewTime(trimmed / 2, trimmed), '339 ms')
  assert.equal(previewTime(trimmed, trimmed), '678 ms')
  assert.equal(previewTime(full, full), '692 ms')
  assert.equal(previewTime(0.5, 12), '0.50 s')
  assert.equal(previewTime(12, 12), '12.00 s')
})

test('Live mix review counts stereo frames once and rolls over minutes after rounding', () => {
  const bytes = rate * 2 * 2 * 75
  const wav = new Blob([wavHeader(bytes, rate), new ArrayBuffer(bytes)])
  const duration = previewDuration(wav, rate, 2)
  assert.equal(duration, 75)
  assert.equal(previewTime(59.98, duration), '1:00.0')
  assert.equal(previewTime(duration, duration), '1:15.0')
})

test('long stereo imports average both channels through the last frame and respect the pad limit', () => {
  const length = 60 * 48000
  const left = new Float32Array(length)
  const right = new Float32Array(length)
  left.set([1, 0, 0.25, -0.5])
  right.set([0, -1, 0.25, 0.5])
  right[length - 1] = 0.75
  const decoded = {
    length,
    duration: 60,
    numberOfChannels: 2,
    getChannelData: (i) => [left, right][i],
  }
  const mono = padSamples(decoded)
  assert.equal(mono.length, length)
  assert.deepEqual([...mono.subarray(0, 4)], [0.5, -0.5, 0.25, 0])
  assert.equal(mono.at(-1), 0.375)
  assert.equal(right.at(-1), 0.75)
  assert.throws(() => padSamples({ ...decoded, duration: 60 + 1 / 48000 }), /60 seconds/)
})

test('stopping a preview leaves sequenced and other pad hits alone', () => {
  const engine = new Engine(newBeat(), rate)
  engine.hit(2, 1)
  engine.hit(2, 1, undefined, true)
  engine.hit(3, 1)
  engine.stopPreview(2)
  assert.deepEqual(
    engine.hits.map((hit) => hit.cut),
    [0, Infinity, Infinity],
  )
})

test('repeated bars keep their position for early input and restart correctly after a count-in', () => {
  const song = { ...newBeat(), chain: true, order: [0, 0, 2, 1] }
  const engine = new Engine(song, rate)
  const bars = []
  engine.onStep = (step, pattern, mask, frame, bar) => {
    if (!step) bars.push([bar, pattern])
  }
  engine.start()
  for (let i = 0; i <= 32; i++) engine.advance()
  assert.deepEqual(bars, [
    [0, 0],
    [1, 0],
    [2, 2],
  ])
  assert.deepEqual(recordPosition(song, 0, 15, 0.11, 0), { pattern: 0, column: 0 })
  assert.deepEqual(recordPosition(song, 0, 15, 0.11, 1), { pattern: 2, column: 0 })
  for (const fromStart of [false, true]) {
    engine.pause()
    engine.countIn(1, true, fromStart)
    render(engine, rate * 2 + 10)
    assert.deepEqual(bars.at(-1), fromStart ? [0, 0] : [2, 2])
  }
})

test('arming just after pause clears the previous note, filter and echo before listening', () => {
  const engine = new Engine(newBeat(), rate)
  engine.note(60, 1, 'test')
  assert.ok(render(engine, 1024).take.some(Boolean))
  engine.pause()
  engine.silence(false, true)
  assert.ok(!render(engine, 2048).take.some(Boolean))
})
