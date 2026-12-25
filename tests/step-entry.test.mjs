import { vary } from '../src/groove.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeStep, makeTrack, playsNotes, preset, sampleRoot, setSampleMode, upgradeSong } from '../src/model.ts'
import { StepEntry, holdSource, recordPosition } from '../src/step-entry.ts'

test('recording anticipates the next beat including swung notes and chain boundaries', () => {
  const song = preset()
  Object.assign(song, { bpm: 120, swing: 0.4, pattern: 2, chain: false })
  assert.deepEqual(recordPosition(song, 2, -1, 0), { pattern: 2, column: 0 })
  assert.deepEqual(recordPosition(song, 2, 0, 0.08), { pattern: 2, column: 0 })
  assert.deepEqual(recordPosition(song, 2, 1, 0.06), { pattern: 2, column: 2 })
  assert.deepEqual(recordPosition(song, 2, 15, 0.06), { pattern: 2, column: 0 })
  song.chain = true
  assert.deepEqual(recordPosition(song, 2, 15, 0.06), { pattern: 3, column: 0 })
  assert.deepEqual(recordPosition(song, 3, 15, 0.06), { pattern: 0, column: 0 })
})

test('sliding changes one pitch of a chord and ends Write only on the last release', () => {
  const cursor = new StepEntry(0)
  cursor.move(15)
  let step = cursor.press('one', null, 60, 1)
  step = cursor.press('two', step, 64, 1)
  assert.equal(cursor.release('two'), false)
  step = cursor.press('one', step, 62, 1)
  assert.deepEqual(step.notes, [62, 64])
  assert.equal(cursor.column, 15)
  assert.equal(cursor.release('one'), true)
})

test('a chord replaces only the pitches and advances on the last release', () => {
  const cursor = new StepEntry(2)
  const original = { ...makeStep(58, 0.42), gate: 3, bend: -7, chance: 0.75, repeats: 2 }
  let step = cursor.press('a', original, 60, 1)
  step = cursor.press('d', step, 64, 1)
  step = cursor.press('midi', step, 60, 1)
  assert.deepEqual(step, { ...original, notes: [60, 64] })
  cursor.release('a')
  cursor.release('midi')
  assert.equal(cursor.column, 0)
  cursor.release('d')
  assert.equal(cursor.column, 1)
  assert.equal(cursor.pattern, 2)
})

test('sample entry is pitched, and a late release cannot move a newly selected step', () => {
  const cursor = new StepEntry(0)
  const pad = { ...makeStep(), sampleKeys: false }
  const note = cursor.press('finger', pad, 68, 1)
  assert.equal(note.sampleKeys, undefined)
  assert.deepEqual(note.notes, [68])
  assert.equal(pad.sampleKeys, false)
  cursor.move(15)
  cursor.release('finger')
  assert.equal(cursor.column, 15)
  cursor.press('finger', null, 65, 1)
  assert.equal(cursor.release('finger'), true)
  assert.equal(cursor.column, 15)
})

test('Hold extends only a neighboring note, never a gap, another hit or a drum one-shot', () => {
  const synth = makeTrack(-1),
    pad = makeTrack(0)
  const row = [makeStep(), null, null, makeStep()]
  assert.equal(holdSource(synth, row, 1), 0)
  assert.equal(holdSource(synth, row, 2), -1)
  assert.equal(holdSource(pad, row, 1), -1)
  pad.chromatic = true
  row[0].gate = 2
  assert.equal(holdSource(pad, row, 2), 0)
  assert.equal(holdSource(pad, row, 3), -1)
})

test('pad mode switches the whole lane without losing chords or changing adjacent drums', () => {
  const song = preset()
  const pad = song.tracks[2]
  const kick = song.patterns[0][2][0]
  const chord = { ...makeStep(), notes: [48, 55], gate: 2, bend: 3 }
  song.patterns[3][2][0] = chord
  assert.equal(playsNotes(pad), false)
  setSampleMode(song, 2, true)
  assert.equal(playsNotes(song.tracks[3]), false)
  assert.equal(playsNotes(pad, kick), true)
  assert.deepEqual(kick.notes, [sampleRoot])
  setSampleMode(song, 2, false)
  assert.equal(playsNotes(pad, chord), false)
  const saved = upgradeSong(structuredClone(song))
  setSampleMode(saved, 2, true)
  assert.deepEqual(saved.patterns[3][2][0], chord)
  assert.equal(playsNotes(saved.tracks[2], chord), true)
})

test('older mixed pads keep their hits at full length and their played notes at pitch', () => {
  const song = preset()
  delete song.tracks[2].chromatic
  const row = song.patterns[0][2]
  row[0] = makeStep(48)
  row[1] = { ...makeStep(48), sampleKeys: true }
  upgradeSong(song)
  const pad = song.tracks[2]
  assert.equal(playsNotes(pad), true)
  assert.equal(playsNotes(pad, row[0]), false)
  assert.equal(playsNotes(pad, row[1]), true)
  assert.deepEqual(row[1].notes, [48])
  setSampleMode(song, 2, false)
  setSampleMode(song, 2, true)
  assert.equal(playsNotes(pad, row[0]), true)
  assert.deepEqual(row[0].notes, [sampleRoot])
})

test('rolling variations changes only the requested track and pattern', () => {
  const song = preset()
  const original = structuredClone(song)
  for (let n = 0; n < 5; n++) vary(song, 0, 0, 3, 4)
  song.patterns[0][4] = original.patterns[0][4]
  assert.deepEqual(song, original)
})

test('Vary uses the song’s pitches on empty lanes and keeps generated bass in C2–B2', () => {
  const song = preset()
  for (const rows of song.patterns)
    for (const track of [0, 1, 6]) rows[track].fill(null)
  song.patterns[1][1][0] = { ...makeStep(47), notes: [47, 50, 54] }
  vary(song, 0, 0, 3, 0)
  for (const step of song.patterns[0][0].filter(Boolean)) assert.ok([11, 2, 6].includes(step.notes[0] % 12))
  for (const [part, octave] of [[0, 3], [0, 4], [1, 2]]) {
    vary(song, 0, part, octave)
    for (const step of song.patterns[0][1].filter(Boolean)) assert.ok(step.notes[0] >= 36 && step.notes[0] < 48)
  }
})

test('a melodic variation preserves chord intervals, rhythm and expression', () => {
  const song = preset()
  const row = song.patterns[0][0]
  row.fill(null)
  const original = { ...makeStep(60), notes: [60, 64, 67], gate: 2.5, bend: 2, chance: 0.65 }
  row[7] = structuredClone(original)
  vary(song, 0, 0, 3, 0)
  assert.equal(row.filter(Boolean).length, 1)
  const offset = row[7].notes[0] - 60
  assert.notEqual(offset, 0)
  assert.deepEqual(row[7], { ...original, notes: original.notes.map((n) => n + offset) })
})
