import { makeStep, playsNotes, type Step, type Track } from './model.ts'

// The edit cursor stays on one pattern even when the transport is playing a chain.
export class StepEntry {
  pattern: number
  column = 0
  private held = new Set<string>()

  constructor(pattern: number) {
    this.pattern = pattern
  }
  get inChord() {
    return this.held.size > 0
  }
  move(column = this.column) {
    this.held.clear()
    this.column = (column + 16) % 16
  }
  press(id: string, cell: Step | null, note: number, velocity: number): Step {
    const add = this.inChord
    this.held.add(id)
    if (add && cell) {
      if (cell.notes.length < 6 && !cell.notes.includes(note)) cell.notes.push(note)
      return cell
    }
    const step = cell ? { ...cell, notes: [note] } : makeStep(note, velocity)
    delete step.sampleKeys
    return step
  }
  release(id: string) {
    if (this.held.delete(id) && !this.inChord) this.move(this.column + 1)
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
