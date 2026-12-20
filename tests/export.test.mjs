import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { exportFile, renderLoop } from '../src/export.ts'
import { emptyPattern, makeStep, preset } from '../src/model.ts'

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
