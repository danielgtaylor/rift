import { ArpClock } from './arp.ts'
import {
  audible,
  clamp,
  gateSeconds,
  patterns,
  patternOrder,
  playsNotes,
  stepDuration,
  synthCount,
  type Song,
} from './model.ts'

// Standard MIDI file, format 1. A conductor track carries tempo and pattern markers.
const ppq = 960
const drumNotes = [36, 38, 42, 46, 49]
type Event = [tick: number, ...bytes: number[]]
type Strike = { attack: number; release: number; velocity: number; pressure: Event[] }

function variableLength(n: number) {
  const bytes = [n & 127]
  while ((n >>= 7)) bytes.unshift(128 | (n & 127))
  return bytes
}

function text(type: number, value: string) {
  const bytes = new TextEncoder().encode(value)
  return [255, type, ...variableLength(bytes.length), ...bytes]
}

export function renderMidi(song: Song) {
  const bars = patternOrder(song)
  const end = bars.length * 4 * ppq
  const tempo = Math.round(60000000 / song.bpm)
  const file = [77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, song.tracks.length + 1, ppq >> 8, ppq & 255]
  function track(name: string, events: Event[]) {
    file.push(77, 84, 114, 107, 0, 0, 0, 0)
    const start = file.length
    file.push(0, ...text(3, name))
    let last = 0
    for (const [at, ...bytes] of events.sort((a, b) => a[0] - b[0])) {
      file.push(...variableLength(at - last), ...bytes)
      last = at
    }
    file.push(...variableLength(end - last), 255, 47, 0)
    const length = file.length - start
    for (let i = 0; i < 4; i++) file[start - 1 - i] = (length >>> (8 * i)) & 255
  }
  const conductor: Event[] = [
    [0, 255, 81, 3, tempo >> 16, (tempo >> 8) & 255, tempo & 255],
    [0, 255, 88, 4, 4, 2, 24, 8],
  ]
  bars.forEach((bar, i) => conductor.push([4 * ppq * i, ...text(6, patterns[bar])]))
  track(song.name, conductor)

  const ticks = (seconds: number) => (seconds * song.bpm * ppq) / 60
  song.tracks.forEach((part, t) => {
    const events: Event[] = []
    const steps = bars.flatMap((bar) => song.patterns[bar][t])
    // MIDI 1.0 pitch bend applies to a whole channel. Give each melodic part
    // its own channel and set the range for slides wider than two semitones.
    const range = Math.ceil(Math.max(2, ...steps.map((step) => Math.abs(step?.bend ?? 0))))
    if (audible(song, t) && range > 2)
      for (const [cc, value] of [
        [101, 0],
        [100, 0],
        [6, range],
        [38, 0],
        [101, 127],
        [100, 127],
      ])
        events.push([0, 0xb0 + t, cc, value])

    const strikes = new Map<number, Strike[]>()
    const bends: Event[] = []
    let time = 0
    for (const [column, step] of steps.entries()) {
      const start = time
      const duration = ticks(stepDuration(song.bpm, song.swing, column))
      time += duration
      if (!step || !audible(song, t)) continue
      const pitched = playsNotes(part, step)
      const channel = pitched ? t : 9
      const notes = pitched ? step.notes : [drumNotes[t - synthCount]]
      const length = ticks(gateSeconds(song, column, step.gate)) / step.repeats
      const velocity = clamp(Math.round(step.velocity * 127), 1, 127)
      for (let repeat = 0; repeat < step.repeats; repeat++) {
        const on = Math.round(start + (repeat * duration) / step.repeats)
        const off = Math.min(end, on + Math.max(1, Math.round(length)))
        const emit = (note: number, i: number, offset = 0, gate = length, accent = 1) => {
          const attack = on + Math.round(offset)
          const releaseAt = Math.min(off, attack + Math.max(1, Math.round(gate)))
          if (attack >= releaseAt) return
          const id = channel * 128 + note
          let lane = strikes.get(id)
          if (!lane) strikes.set(id, (lane = []))
          const pressure: Event[] = []
          lane.push({
            attack,
            release: releaseAt,
            velocity: Math.min(127, Math.round(velocity * accent)),
            pressure,
          })
          const curve = pitched && step.aftertouch?.[i]
          if (curve) {
            let prior: number | undefined
            for (const [position, value] of curve) {
              const at = on + Math.round(length * position)
              if (at <= attack) prior = value
              else if (at < releaseAt) pressure.push([at, 0xa0 + channel, note, Math.round(clamp(value) * 127)])
            }
            if (prior !== undefined)
              pressure.push([attack, 0xa0 + channel, note, Math.round(clamp(prior) * 127)])
          }
        }
        if (pitched && part.arp.on) {
          const clock = new ArpClock()
          while (clock.next < length - 1e-6) {
            const hit = clock.strike(part.arp, notes, ppq, column % 16, song.swing, length)
            if (hit) emit(hit.note, hit.source, hit.at, hit.duration, hit.accent)
          }
        } else notes.forEach((note, i) => emit(note, i))
        if (pitched && step.bend) {
          for (let j = 1; j <= 32; j++) {
            const x = j / 32
            const at = on + Math.round((length - 1) * (step.bendStart + (1 - step.bendStart) * x))
            if (at >= off) break
            const bend = Math.round(8192 + (8191 * step.bend * x * x * (3 - 2 * x)) / range)
            bends.push([at, 0xe0 + channel, bend & 127, bend >> 7])
          }
          bends.push([off, 0xe0 + channel, 0, 64])
        }
      }
    }
    // Long arps can emit attacks beyond a later step. Pair in time order,
    // merging unisons and ending pressure before a pitch is struck again.
    for (const [id, lane] of strikes) {
      const channel = id >> 7,
        note = id & 127
      lane.sort((a, b) => a.attack - b.attack)
      for (let i = 0; i < lane.length; i++) {
        const hit = lane[i]
        while (lane[i + 1]?.attack === hit.attack) {
          const other = lane[++i]
          hit.release = Math.max(hit.release, other.release)
          if (other.velocity >= hit.velocity) {
            hit.velocity = other.velocity
            hit.pressure = other.pressure
          }
        }
        const release = Math.min(hit.release, lane[i + 1]?.attack ?? end)
        events.push([hit.attack, 0x90 + channel, note, hit.velocity])
        for (const point of hit.pressure) if (point[0] < release) events.push(point)
        events.push([release, 0x80 + channel, note, 0])
      }
    }
    track(part.name, events.concat(bends))
  })
  return Uint8Array.from(file)
}
