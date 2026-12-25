// Solo cello, Karoryfer x bigcat v1.001 (CC0). Keep the attack and body
// on the same pitch clock as the oscillators, including bends and pressure.
import { recording, type Recordings, type Stroke } from './recordings.ts'

function read({ period, data, loop }: Stroke, phase: number) {
  let pos = phase * period
  if (pos < 0) return 0
  if (pos >= data.length) {
    if (!loop) return 0
    pos = data.length - loop + ((pos - data.length) % loop)
  }
  const i = Math.floor(pos)
  const next = data[i + 1] ?? data[data.length - loop] ?? 0
  return (data[i] + (next - data[i]) * (pos - i)) / 32768
}

export function celloPad(phase: number, staccato: boolean) {
  const cello = recording('cello')
  return read(staccato ? cello.short : cello.arco, phase)
}

export class Bow {
  zone: Recordings['cello']['zones'][number]
  low = new Float32Array(8)
  constructor(note: number) {
    const { zones } = recording('cello')
    this.zone = zones.reduce((a, b) => (Math.abs(a.root - note) <= Math.abs(b.root - note) ? a : b))
  }
  read(voice: number, phase: number, velocity: number, tone: number, bite: number) {
    const { bow, bite: attack } = this.zone
    // Overlay a short, accented bow stroke. The sustained stroke carries
    // the note through the loop even with Bite fully clockwise.
    const stroke = read(bow, phase) + read(attack, phase) * bite * velocity
    const brightness = 0.055 + tone * (0.44 + velocity * 0.5)
    this.low[voice] += brightness * (stroke - this.low[voice])
    return this.low[voice] * (2.64 - 0.42 * bite)
  }
}
