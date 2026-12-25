import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { exportFile, renderLoop } from '../src/export.ts'
import { emptyPattern, makeStep, newBeat, preset } from '../src/model.ts'

// Read the absolute times back from a format 1 SMF, including variable-length deltas.
function readMidi(bytes) {
  const data = Buffer.from(bytes)
  assert.equal(data.toString('ascii', 0, 4), 'MThd')
  assert.equal(data.readUInt16BE(8), 1)
  assert.equal(data.readUInt16BE(12), 960)
  let pos = 14
  function length() {
    let value = 0
    do {
      value = value * 128 + (data[pos] & 127)
    } while (data[pos++] & 128)
    return value
  }
  const tracks = Array.from({ length: data.readUInt16BE(10) }, () => {
    assert.equal(data.toString('ascii', pos, pos + 4), 'MTrk')
    const end = pos + 8 + data.readUInt32BE(pos + 4)
    pos += 8
    let tick = 0
    const events = []
    while (pos < end) {
      tick += length()
      const status = data[pos++]
      if (status === 255) {
        const type = data[pos++]
        const size = length()
        events.push([tick, status, type, ...data.subarray(pos, pos + size)])
        pos += size
      } else {
        assert.ok(status >= 128 && status < 240)
        assert.ok(data[pos] < 128 && data[pos + 1] < 128)
        events.push([tick, status, data[pos++], data[pos++]])
      }
    }
    assert.equal(pos, end)
    return events
  })
  assert.equal(pos, data.length)
  return tracks
}

test('MIDI follows the selected pattern, swing, chords, repeats, expression and solo', () => {
  const song = preset()
  Object.assign(song, { chain: false, pattern: 2, bpm: 120, swing: 0.25 })
  const rows = (song.patterns[2] = emptyPattern())
  rows[0][1] = {
    ...makeStep(60, 0.5),
    notes: [60, 67],
    gate: 1,
    bend: -12,
    aftertouch: [[[0.5, 1]]],
  }
  rows[1][0] = makeStep(48)
  rows[2][0] = { ...makeStep(), repeats: 3 }
  rows[6][15] = { ...makeStep(77), gate: 4 }
  for (const i of [0, 2, 6]) song.tracks[i].solo = true
  const file = exportFile(song, [], 48000, 'midi')
  assert.match(file.name, /Pattern C - 120 BPM\.mid$/)
  const tracks = readMidi(file.bytes)
  assert.equal(tracks.length, 8)
  for (const track of tracks) assert.deepEqual(track.at(-1), [3840, 255, 47])
  const [tempo, lead, bass, kick] = tracks
  assert.deepEqual(tempo[1], [0, 255, 81, 7, 161, 32])
  assert.deepEqual(
    lead.filter((e) => e[1] === 144),
    [
      [300, 144, 60, 64],
      [300, 144, 67, 64],
    ],
  )
  assert.ok(lead.some(([at, type, note, v]) => at === 390 && type === 160 && note === 60 && v === 127))
  assert.ok(lead.some((e) => e[1] === 224 && e[3] < 64))
  assert.deepEqual(lead.at(-2), [480, 224, 0, 64])
  assert.equal(bass.length, 2)
  assert.deepEqual(
    kick.filter((e) => e[1] === 153).map((e) => e.slice(0, 3)),
    [
      [0, 153, 36],
      [100, 153, 36],
      [200, 153, 36],
    ],
  )
  assert.deepEqual(tracks[7].at(-2), [3840, 134, 77, 0])
})

test('overlapping arps export one matched attack and release per pitch at each tick', () => {
  const song = preset()
  Object.assign(song, { chain: false, pattern: 0, bpm: 120, swing: 0 })
  const rows = (song.patterns[0] = emptyPattern())
  song.tracks[0].arp.on = true
  rows[0][0] = { ...makeStep(60), gate: 16 }
  rows[0][4] = { ...makeStep(60), gate: 1 }
  const lead = readMidi(exportFile(song, [], 48000, 'midi').bytes)[1]
  const notes = lead.filter(([, kind]) => kind === 144 || kind === 128)
  assert.equal(notes.length, 32)
  for (let i = 0; i < 16; i++) {
    assert.deepEqual(notes[2 * i].slice(0, 3), [240 * i, 144, 60])
    assert.deepEqual(notes[2 * i + 1], [240 * i + 144, 128, 60, 0])
  }
})

test('chain MIDI starts on the chosen bar, wraps and ends after four bars', () => {
  const song = preset()
  song.pattern = 2
  const tracks = readMidi(exportFile(song, [], 48000, 'midi').bytes)
  assert.deepEqual(
    tracks[0].filter((e) => e[2] === 6).map((e) => [e[0], String.fromCharCode(e[3])]),
    [
      [0, 'C'],
      [3840, 'D'],
      [7680, 'A'],
      [11520, 'B'],
    ],
  )
  for (const track of tracks) assert.equal(track.at(-1)[0], 15360)
})

test('ZIP contains the standalone files, aligned after inserts and before shared Punch FX', () => {
  const song = preset()
  song.chain = false
  song.name = '../Test: groove'
  song.tracks[1].mute = true
  song.tracks[2].name = song.tracks[3].name = 'hit/é'
  song.tracks[2].rack.bypass = true
  const rate = 12000
  const render = (kind) => exportFile(song, [], rate, kind)
  const pack = render('all')
  assert.equal(pack.type, 'application/zip')
  assert.doesNotMatch(pack.name, /[/:]/)
  const files = unzipSync(pack.bytes)
  const mix = render('mix')
  const midi = render('midi')
  assert.equal(Object.keys(files).length, 9)
  assert.deepEqual(files[mix.name], mix.bytes)
  assert.deepEqual(files[midi.name], midi.bytes)
  const stems = unzipSync(render('tracks').bytes)
  assert.equal(Object.keys(stems).length, 7)
  for (const [i, name] of Object.keys(stems).sort().entries()) {
    assert.equal(name.split('/').length, 2)
    assert.deepEqual(files[name], stems[name])
    const data = Buffer.from(stems[name])
    assert.equal(data.readUInt16LE(34), 24)
    assert.equal(data.readUInt32LE(24), rate)
    assert.equal(data.readUInt32LE(40), Math.round((rate * 240) / song.bpm) * 6)
    assert.equal(data.subarray(44).some(Boolean), i !== 1)
  }
  const lead = render(0)
  assert.deepEqual(lead.bytes, stems['Tracks/01 Lead - 122 BPM.wav'])
  song.punches = []
  assert.deepEqual(render(0).bytes, lead.bytes)
  assert.notDeepEqual(new Uint8Array(renderLoop(song, [], rate)), mix.bytes)
  song.tracks[0].rack.bypass = true
  assert.notDeepEqual(render(0).bytes, lead.bytes)
})

test('chance is rolled once per exported step for MIDI, mix and stems without editing the song', (t) => {
  const song = preset()
  song.chain = false
  song.patterns = song.patterns.map(emptyPattern)
  song.patterns[0][2][1] = { ...makeStep(), chance: 0.5 }
  song.punches = []
  const random = t.mock.method(Math, 'random', () => 0.9)
  random.mock.mockImplementationOnce(() => 0.1)
  const files = unzipSync(exportFile(song, [], 12000, 'all').bytes)
  assert.equal(random.mock.callCount(), 1)
  assert.equal(song.patterns[0][2][1].chance, 0.5)
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('.mid')) assert.equal(readMidi(data)[3].filter((e) => e[1] === 153).length, 1)
    else assert.equal(data.subarray(44).some(Boolean), !name.includes('/') || name.includes('03 Club Kick'))
  }
})

test('a custom recording on a dry track is isolated and exported at the right stereo level', () => {
  const song = preset()
  song.chain = false
  song.patterns[0] = emptyPattern()
  song.patterns[0][3][0] = makeStep(60, 1)
  const track = song.tracks[3]
  Object.assign(track, { sample: 20, volume: 1, pan: 1, reverse: false, trim: 0, end: 1, tune: 0 })
  track.rack.bypass = true
  const samples = []
  samples[20] = new Float32Array(500).fill(-0.5)
  const data = Buffer.from(exportFile(song, samples, 12000, 3).bytes)
  const offset = 44 + 120 * 6
  assert.equal(data.readIntLE(offset, 3), 0)
  assert.equal(data.readIntLE(offset + 3, 3), -2097152)
  assert.ok(!data.subarray(44 + 500 * 6).some(Boolean))
})

test('MIDI expands held arps with triplets, accents, rests and the original pressure timeline', () => {
  const song = preset()
  Object.assign(song, { chain: false, bpm: 120, swing: 0 })
  const rows = (song.patterns[0] = emptyPattern())
  const arp = song.tracks[0].arp
  Object.assign(arp, { on: true, rate: 2, gate: 0.5 })
  arp.rhythm[1] = 0
  arp.rhythm[2] = 2
  rows[0][0] = { ...makeStep(60, 0.5), notes: [60, 67], gate: 4, aftertouch: [null, [[0.5, 1]]] }
  rows[0][4] = { ...makeStep(62), gate: 1 }
  const lead = readMidi(exportFile(song, [], 48000, 'midi').bytes)[1]
  assert.deepEqual(
    lead.filter((e) => e[1] === 144),
    [
      [0, 144, 60, 64],
      [640, 144, 67, 86],
      [960, 144, 62, 109],
    ],
  )
  assert.ok(lead.some(([tick, status, n, v]) => tick === 640 && status === 160 && n === 67 && v === 127))
  assert.deepEqual(
    lead.filter((e) => e[1] === 128).map((e) => e[0]),
    [160, 800, 1120],
  )
})

test('MIDI follows the per-track arp rhythm start', () => {
  const song = preset()
  Object.assign(song, { chain: false, swing: 0 })
  song.patterns[0] = emptyPattern()
  song.patterns[0][0][5] = { ...makeStep(60), gate: 2 }
  const arp = song.tracks[0].arp
  Object.assign(arp, { on: true, rate: 3 })
  arp.rhythm[5] = 0
  const first = () => readMidi(exportFile(song, [], 48000, 'midi').bytes)[1].find((e) => e[1] === 144)[0]
  assert.equal(first(), 6 * 240)
  arp.retrigger = true
  assert.equal(first(), 5 * 240)
})

function impulse(song) {
  const track = song.tracks[2]
  Object.assign(track, { sample: 21, volume: 1, pan: 0, reverse: false, trim: 0, end: 1, tune: 0 })
  track.rack.bypass = true
  const samples = []
  samples[21] = new Float32Array(512)
  samples[21][96] = 0.8
  return samples
}

test('repeat exports use the same custom order in MIDI and audio without editing the project', () => {
  const song = { ...newBeat(), chain: true, order: [0, 0, 3] }
  const samples = impulse(song)
  song.patterns[0][2][0] = makeStep()
  song.patterns[3][2][4] = makeStep()
  const markers = readMidi(exportFile(song, [], 8000, 'midi', 2).bytes)[0].filter((e) => e[2] === 6)
  assert.equal(markers.map((e) => String.fromCharCode(e[3])).join(''), 'AADAAD')
  const wav = exportFile(song, samples, 8000, 'mix', 2)
  assert.equal(wav.bytes.length, 44 + 8000 * 4 * 12)
  const pcm = Buffer.from(wav.bytes.subarray(44))
  const peaks = []
  for (let i = 0; i < pcm.length / 4; i++)
    if (Math.abs(pcm.readInt16LE(i * 4)) > 1000) peaks.push(i)
  assert.deepEqual(peaks, [96, 16096, 36096, 48096, 64096, 84096])
  const finished = Buffer.from(exportFile(song, samples, 8000, 'mix', 2, 'song').bytes.subarray(44))
  assert.equal(finished.readInt16LE(96 * 4), finished.readInt16LE(48096 * 4))
  assert.equal(finished.readInt16LE(96 * 4), pcm.readInt16LE(96 * 4))
  assert.deepEqual(song.order, [0, 0, 3])
})

test('loop export carries a late delay tap through both the warm-up and the repeat seam', () => {
  const song = { ...newBeat(), chain: true, order: [0, 1] }
  const samples = impulse(song)
  song.patterns[1][2][15] = makeStep()
  const rack = song.tracks[2].rack
  rack.bypass = false
  for (const fx of rack.fx) fx.on = false
  Object.assign(rack.fx[2], { on: true, a: 2, b: 0, mix: 0.8 })
  const pcm = Buffer.from(exportFile(song, samples, 8000, 'mix', 2).bytes.subarray(44))
  assert.equal(pcm.length, 64000 * 4)
  for (const pass of [0, 32000]) {
    const frame = (n) => Math.abs(pcm.readInt16LE((pass + n) * 4))
    // The last hit lands 904 frames before the end. Its echo arrives 4000 frames later.
    assert.ok(frame(31096) > frame(3096))
    assert.ok(frame(3096) > 1000)
    assert.equal(frame(3095), 0)
    assert.equal(frame(7096), 0)
  }
  const finished = Buffer.from(exportFile(song, samples, 8000, 'mix', 2, 'song').bytes.subarray(44))
  assert.equal(finished.length, 80000 * 4)
  assert.equal(finished.readInt16LE(3096 * 4), 0)
  assert.ok(Math.abs(finished.readInt16LE(35096 * 4)) > 1000)
  assert.ok(Math.abs(finished.readInt16LE(67096 * 4)) > 1000)
})

test('Song gives all WAVs the same ending, preserves one-shots and never starts another bar', () => {
  const song = { ...newBeat(), bpm: 137 }
  const samples = impulse(song)
  song.patterns[0][2][0] = makeStep()
  song.patterns[0][3][15] = makeStep()
  Object.assign(song.tracks[3], { sample: 22, volume: 1, tune: 0 })
  song.tracks[3].rack.bypass = true
  samples[22] = new Float32Array(24000).fill(0.2)
  const frames = Math.round(8000 * 240 / song.bpm)
  assert.notEqual(frames % 128, 0)
  const files = unzipSync(exportFile(song, samples, 8000, 'all', 1, 'song').bytes)
  const wavs = Object.entries(files).filter(([name]) => name.endsWith('.wav'))
  assert.equal(wavs.length, 8)
  for (const [name, wav] of wavs) {
    const size = name.startsWith('Tracks/') ? 6 : 4
    assert.equal(wav.length, 44 + (frames + 16000) * size)
    assert.ok(!wav.subarray(-size).some(Boolean))
    if (name.startsWith('Tracks/03')) {
      assert.ok(wav.subarray(44, 44 + frames * size).some(Boolean))
      assert.ok(!wav.subarray(44 + frames * size).some(Boolean))
    }
    if (name.startsWith('Tracks/04')) {
      const level = offset => Buffer.from(wav).readIntLE(44 + (frames + offset) * size, 3)
      assert.ok(level(2000) > 0)
      assert.ok(Math.abs(level(14000) / level(2000) - 0.5) < 0.001)
    }
  }
  const midi = exportFile(song, [], 8000, 'midi')
  assert.deepEqual(exportFile(song, [], 8000, 'midi', 1, 'song'), midi)
  assert.deepEqual(Object.entries(files).find(([name]) => name.endsWith('.mid'))[1], midi.bytes)
})
