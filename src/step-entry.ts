import {
  makeStep,
  patternIndex,
  playsNotes,
  stepDuration,
  type Song,
  type Step,
  type Track,
} from './model.ts'

// Allow a little more room for playing behind the beat than ahead of it.
// The short and long halves of a swung beat each have their own window.
export function recordPosition(song: Song, pattern: number, step: number, elapsed: number, bar = 0) {
  if (!song.chain) pattern = song.pattern
  if (step < 0) return { pattern, column: 0 }
  if (elapsed < 0.6 * stepDuration(song.bpm, song.swing, step)) return { pattern, column: step }
  if (step === 15 && song.chain)
    pattern = song.order ? song.order[(bar + 1) % song.order.length] : patternIndex(pattern + 1)
  return { pattern, column: (step + 1) % 16 }
}

// The edit cursor stays on one pattern even when the transport is playing a chain.
export class StepEntry {
  pattern: number
  column = 0
  private held = new Set<string>()
  // Keep released chord tones until the final finger lifts. A moving
  // pointer replaces only its own pitch, even across a unison.
  private pitches = new Map<string, number>()

  constructor(pattern: number) {
    this.pattern = pattern
  }
  get inChord() {
    return this.held.size > 0
  }
  move(column = this.column) {
    this.held.clear()
    this.pitches.clear()
    this.column = (column + 16) % 16
  }
  press(id: string, cell: Step | null, note: number, velocity: number): Step {
    const step = cell ? { ...cell } : makeStep(note, velocity)
    this.held.add(id)
    this.pitches.set(id, note)
    step.notes = [...new Set(this.pitches.values())].slice(0, 6)
    if (step.aftertouch) step.aftertouch = step.aftertouch.slice(0, step.notes.length)
    delete step.sampleKeys
    return step
  }
  release(id: string) {
    if (!this.held.delete(id) || this.inChord) return false
    return this.advance()
  }
  advance() {
    if (this.column === 15) return true
    this.move(this.column + 1)
    return false
  }
}

// Hold only into an empty step adjoining a note or its existing tail.
export function holdSource(track: Track, row: (Step | null)[], column: number) {
  if (row[column]) return -1
  for (let i = column - 1; i >= 0; i--) {
    const step = row[i]
    if (!step) continue
    if (!playsNotes(track, step) || step.repeats !== 1) return -1
    return i + Math.max(1, step.gate) >= column ? i : -1
  }
  return -1
}
