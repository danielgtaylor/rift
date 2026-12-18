// FreePats Upright Piano KW, soft layer. The phase clock is in string
// cycles so unison, pitch slides and aftertouch work across sample zones.
import bank from './assets/upright.json' with { type: 'json' }
import { decode } from './pcm.ts'

const keys = bank.map(({ root, pcm }) => ({
  period: 16000 / (440 * 2 ** ((root - 69) / 12)),
  data: decode(pcm),
}))

export class Hammer {
  key: (typeof keys)[number]
  low = new Float32Array(8)
  constructor(note: number) {
    this.key = keys[Math.max(0, Math.min(keys.length - 1, Math.round((note - bank[0].root) / 6)))]
  }
  read(voice: number, phase: number, velocity: number, tone: number, felt: number) {
    const { data, period } = this.key
    const pos = Math.max(0, phase * period)
    if (pos >= data.length - 1) return 0
    const i = Math.floor(pos)
    const sample = (data[i] + (data[i + 1] - data[i]) * (pos - i)) / 32768
    const brightness = (0.08 + tone * 0.92) * (0.4 + velocity * 0.6)
    this.low[voice] += (sample - this.low[voice]) * brightness
    return (this.low[voice] + (sample - this.low[voice]) * (1 - felt)) * 2.57
  }
}
