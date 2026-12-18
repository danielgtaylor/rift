// Solo cello, Karoryfer x bigcat v1.001 (CC0). Keep the attack and body
// on the same pitch clock as the oscillators, including bends and pressure.
import bank from './assets/cello.json' with { type: 'json' }
import { decode } from './pcm.ts'

function take(root: number, { cents, pcm, loop }: typeof bank.arco) {
  const period = 16000 / (440 * 2 ** ((root + cents / 100 - 69) / 12))
  return { period, data: decode(pcm), loop }
}

const zones = bank.zones.map(({ root, bow, bite }) => ({
  root,
  bow: take(root, bow),
  bite: take(root, bite),
}))
const arco = take(60, bank.arco)
const short = zones.find((z) => z.root === 60)!.bite

function read({ period, data, loop }: typeof arco, phase: number) {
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

export const celloPad = (phase: number, staccato: boolean) => read(staccato ? short : arco, phase)

export class Bow {
  zone: (typeof zones)[number]
  low = new Float32Array(8)
  constructor(note: number) {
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
