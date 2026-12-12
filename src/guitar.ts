// FreePats FSBS Direct, bridge pickup (CC0). The bank contains alternate picks
// at each root, trimmed to the attack and a crossfaded sustain loop, mono 24 kHz.
import bank from './assets/bridge.json' with { type: 'json' }

function decode(pcm: string) {
  // AudioWorkletGlobalScope in Electron has no window.atob. Node 24 has atob.
  const bytes: Uint8Array =
    'fromBase64' in Uint8Array && typeof Uint8Array.fromBase64 === 'function'
      ? Uint8Array.fromBase64(pcm)
      : Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0))
  return new Int16Array(bytes.buffer)
}

const strings = bank.map(({ root, takes }) => ({
  root,
  period: 24000 / (440 * 2 ** ((root - 69) / 12)),
  takes: takes.map(({ loop, pcm }) => ({ loop, data: decode(pcm) })),
}))

// Phase counts string cycles, so bends, detune and modulation use the same
// pitch clock as the other oscillators. Pick a recording only once per attack.
export class Pick {
  string: (typeof strings)[number]
  stroke: number
  damped = new Float32Array(8)
  mute: number
  constructor(note: number, stroke: number, velocity: number) {
    this.string = strings.reduce((a, b) => (Math.abs(note - a.root) <= Math.abs(note - b.root) ? a : b))
    this.stroke = stroke
    this.mute = Math.min(1, Math.max(0, (0.83 - velocity) * 8))
  }
  read(voice: number, phase: number, age: number, tone: number, gain: number) {
    const { period, takes } = this.string
    const { loop, data } = takes[(this.stroke + voice) % takes.length]
    // Each side is a different performance. Offset the second pick slightly.
    let pos = phase * period - (voice % 2) * 84
    if (pos < 0) return 0
    if (pos >= data.length - 1) pos = data.length - loop - 1 + ((pos - data.length + 1) % loop)
    const i = Math.floor(pos)
    const sample = (data[i] + (data[i + 1] - data[i]) * (pos - i)) / 32768
    // Palm pressure damps upper modes first, leaving the pick and a low thump.
    const pressure = this.mute * (1 - Math.exp(-age * 105))
    const alpha = (0.04 + tone * 0.83) * (1 - pressure * 0.93)
    this.damped[voice] += alpha * (sample - this.damped[voice])
    return this.damped[voice] * (0.5 + gain * gain * 42) * Math.exp(-age * this.mute * 28)
  }
}

// Fixed cabinet EQ. Coefficients and state are private to each amp channel.
class Section {
  z1 = 0
  z2 = 0
  b0: number
  b1: number
  b2: number
  a1: number
  a2: number
  constructor(rate: number, hz: number, q: number, mode: 'low' | 'high' | number) {
    const w = 2 * Math.PI * Math.min(0.45, hz / rate)
    const c = Math.cos(w),
      h = Math.sin(w) / (2 * q)
    const boost = typeof mode === 'number' ? 10 ** (mode / 40) : 1
    const scale = 1 / (1 + h / boost)
    this.a1 = -2 * c * scale
    this.a2 = (1 - h / boost) * scale
    if (typeof mode === 'number') {
      this.b0 = (1 + h * boost) * scale
      this.b1 = this.a1
      this.b2 = (1 - h * boost) * scale
    } else {
      const sign = mode === 'low' ? 1 : -1
      this.b0 = this.b2 = (1 - sign * c) * 0.5 * scale
      this.b1 = sign * 2 * this.b0
    }
  }
  run(x: number) {
    const y = this.b0 * x + this.z1
    this.z1 = this.b1 * x - this.a1 * y + this.z2
    this.z2 = this.b2 * x - this.a2 * y
    return y
  }
}

export class Stack {
  boost: Section
  coupling: Section
  cabinet: Section[]
  constructor(rate: number) {
    this.boost = new Section(rate, 280, 0.65, 'high')
    this.coupling = new Section(rate, 66, 0.71, 'high')
    this.cabinet = [
      new Section(rate, 81, 1.16, 'high'),
      new Section(rate, 146, 1.5, 4.5),
      new Section(rate, 480, 0.88, -7),
      new Section(rate, 1550, 1.8, 1.6),
      new Section(rate, 2350, 3.2, -2.6),
      new Section(rate, 3420, 1.68, 6.8),
      new Section(rate, 4820, 0.87, 'low'),
      new Section(rate, 5400, 0.58, 'low'),
    ]
  }
  run(x: number) {
    // Tighten the bass before the asymmetric preamp. Driving the root and
    // fifth together creates the intermodulation of a distorted power chord.
    const pre = Math.tanh(0.19 + x * 0.53 + this.boost.run(x) * 1.4) - Math.tanh(0.19)
    let y = Math.tanh(this.coupling.run(pre) * 4.6)
    for (const filter of this.cabinet) y = filter.run(y)
    return y * 0.4
  }
}
