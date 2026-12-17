import type { Song, Track } from './model.ts'

// Stable oscillator IDs independent of the built-in wave list. The saved
// instrument refers to a pad number, even when its recording is replaced.
export const padWave = 100
export const frameCount = 32
export const padSize = 128

const partials = 24
const sine = Float64Array.from({ length: padSize }, (_, i) => Math.sin((2 * Math.PI * i) / padSize))
const hann = Float64Array.from({ length: padSize }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / padSize))

// Measure the harmonics in two C4 periods at a time. Fold the halves of
// the Hann window together, then resynthesize one periodic cycle with
// consistent phases so adjacent frames morph without cancelling the note.
function analyze(data: Float32Array, rate: number, start: number, end: number, reverse: boolean) {
  const result = new Float32Array((frameCount + 1) * padSize)
  const cycle = new Float64Array(padSize)
  const period = Math.min(rate / 261.625565, (end - start) / 2)
  const mask = padSize - 1
  for (let frame = 0; frame <= frameCount; frame++) {
    // Give short transients more of the Position knob's travel.
    const time = (frame / frameCount) ** 2
    const at = start + time * (end - start - 2 * period)
    const offset = (reverse ? frameCount - frame : frame) * padSize
    for (let i = 0; i < padSize; i++) {
      const p = at + (i / padSize) * period
      cycle[i] = data[Math.floor(p)] * hann[i] + data[Math.floor(p + period)] * (1 - hann[i])
    }
    for (let k = 1; k <= partials; k++) {
      let re = 0,
        im = 0
      for (let i = 0; i < padSize; i++) {
        re += cycle[i] * sine[(k * i + padSize / 4) & mask]
        im += cycle[i] * sine[(k * i) & mask]
      }
      const amplitude = Math.sqrt(re * re + im * im)
      for (let i = 0; i < padSize; i++) {
        result[offset + i] += amplitude * sine[(k * i + k * (k - 1) * 3) & mask]
      }
    }
    // Let the quiet ringing tail sustain, without amplifying digital silence.
    let peak = 0.02
    for (let i = offset; i < offset + padSize; i++) peak = Math.max(peak, Math.abs(result[i]))
    for (let i = offset; i < offset + padSize; i++) result[i] *= 0.94 / peak
  }
  return result
}

// Clip buffers are immutable. Cache just the current trim per pad and allow
// old recordings to be collected when the project and undo history let go.
type Table = { start: number; end: number; reverse: boolean; rate: number; bank: Float32Array }
const cache = new WeakMap<Float32Array, Table[]>()
export function padTable(pad: number, t: Track, data: Float32Array, rate: number) {
  let tables = cache.get(data)
  if (!tables) cache.set(data, (tables = []))
  const start = Math.floor(t.trim * data.length)
  const end = Math.ceil(t.end * data.length)
  const old = tables[pad]
  if (old && old.rate === rate && old.start === start && old.end === end && old.reverse === t.reverse)
    return old.bank
  const bank = analyze(data, rate, start, end, t.reverse)
  tables[pad] = { start, end, rate, reverse: t.reverse, bank }
  return bank
}

export function padTables(song: Song, rate: number, sample: (id: number) => Float32Array) {
  const tables: Float32Array[] = []
  for (const part of song.parts) {
    for (const osc of part.oscs) {
      const pad = osc.wave - padWave
      if (pad < 0 || tables[pad]) continue
      const t = song.tracks[song.parts.length + pad]
      if (t) tables[pad] = padTable(pad, t, sample(t.sample), rate)
    }
  }
  return tables
}
