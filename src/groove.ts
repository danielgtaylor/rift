import { clamp, makeStep, playsNotes, sampleRoot, synthCount, type Pattern, type Song } from './model.ts'

const pick = <T>(values: T[]) => values[Math.floor(Math.random() * values.length)]
const scale = [0, 3, 5, 7, 10, 12, 15]

function generate(row: Pattern[number], track: number, root: number, melodic: boolean) {
  for (let i = 0; i < row.length; i++) {
    if (track === 1) {
      const note = makeStep(root - 24 + pick(scale.slice(0, 4)), 0.88)
      note.gate = i % 4 === 0 ? 2.6 : 0.6
      row[i] = i % 4 === 0 || Math.random() < 0.14 ? note : null
    } else if (melodic) {
      const base = track < synthCount ? root : sampleRoot
      row[i] = !i || Math.random() < 0.42 ? makeStep(base + pick(scale), 0.6 + Math.random() * 0.36) : null
    } else {
      const odds = [
        i % 4 === 0 ? 0.94 : 0.09,
        i % 8 === 4 ? 0.94 : 0.06,
        i % 2 === 0 ? 0.88 : 0.22,
        i % 8 === 4 ? 0.67 : 0.08,
        0.2,
      ]
      row[i] =
        Math.random() < odds[track - synthCount]
          ? makeStep(sampleRoot, i % 4 ? 0.48 + Math.random() * 0.37 : 0.97)
          : null
    }
  }
  if (!row.some(Boolean)) row[0] = makeStep()
}

// Restrict a variation to one lane. Preserve chord intervals, articulation and timing.
export function vary(song: Song, pattern: number, part: number, octave: number, track?: number) {
  const rows = song.patterns[pattern]
  const root = clamp((octave + (part === 1 ? 2 : 1)) * 12, 36, 84)
  if (track === undefined) {
    rows.forEach((row, t) => generate(row, t, root, playsNotes(song.tracks[t])))
    return
  }
  const row = rows[track]
  const melodic = playsNotes(song.tracks[track])
  if (!row.some(Boolean)) return generate(row, track, root, melodic)
  if (melodic) {
    const cells = row.filter((cell) => cell !== null)
    const palette = [...new Set(cells.map((cell) => cell.notes[0]))]
    const chosen = pick(cells)
    for (const cell of cells) {
      if (cell !== chosen && Math.random() > 0.45) continue
      const base = cell.notes[0]
      const inRange = (delta: number) =>
        delta !== 0 && cell.notes.every((n) => n + delta >= 12 && n + delta <= 108)
      let options = palette.map((n) => n - base).filter(inRange)
      if (!options.length) options = [-12, -5, 5, 7, 12].filter(inRange)
      if (!options.length) continue
      const delta = pick(options)
      cell.notes = cell.notes.map((n) => n + delta)
      delete cell.sampleKeys
    }
  } else {
    // Favor the offbeats so a kick can pick up a fill without losing the downbeat.
    const candidates = row.map((_, i) => i).filter((i) => i % 4 !== 0)
    const count = 1 + Math.floor(Math.random() * 3)
    for (let j = 0; j < count; j++) {
      const i = pick(candidates)
      candidates.splice(candidates.indexOf(i), 1)
      row[i] = row[i] && row.filter(Boolean).length > 1 ? null : makeStep(sampleRoot, 0.48 + Math.random() * 0.37)
    }
  }
}
