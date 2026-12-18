import { clamp } from './model.ts'
import { Band, Growl, fold } from './resonator.ts'

const tau = 2 * Math.PI
const vowels = [
  [320, 850, 2250],
  [500, 980, 2450],
  [790, 1190, 2700],
  [570, 1820, 2550],
  [300, 2350, 3150],
]
export const vowelNames = ['OO', 'OH', 'AH', 'EH', 'EE']
export const grainTime = (x: number) => 0.076 * 4 ** x
export const carrier = (x: number) => 240 * 8 ** x
export const riseBeats = (x: number) => 4 * 2 ** -Math.round(2 * x)
export const pulseRate = (x: number) => [0.5, 1, 1.5, 2, 3, 4, 8][Math.round((x + 1) * 3)]
export const combHz = (x: number) => 185 * 2 ** (x * 1.8)

// Fractional taps into a circular buffer. Age guards allow instant resets
// without clearing delay memory on the render thread.
function read(data: Float32Array, head: number, lag: number, valid: number) {
  if (lag + 1 > valid) return 0
  const at = (head + data.length - lag) % data.length
  const i = Math.floor(at)
  return data[i] + (data[(i + 1) % data.length] - data[i]) * (at - i)
}

class Delay {
  private buffer: Float32Array
  private head = 0
  private valid = 0
  constructor(size: number) {
    this.buffer = new Float32Array(size)
  }
  clear() {
    this.valid = 0
  }
  tap(lag: number) {
    return read(this.buffer, this.head, lag, this.valid)
  }
  write(input: number) {
    this.buffer[this.head] = input
    this.head = (this.head + 1) % this.buffer.length
    if (this.valid < this.buffer.length) this.valid++
  }
}

// A pair of overlapping pitch-shifting windows. The disappearing head
// jumps back only at zero gain, so a rising sweep has no hard seams.
function shift(data: Float32Array, head: number, valid: number, phase: number, span: number) {
  const second = phase < 0.5 ? phase + 0.5 : phase - 0.5
  const mix = 0.5 - 0.5 * Math.cos(tau * phase)
  return (
    mix * read(data, head, 2 + (1 - phase) * span, valid) +
    (1 - mix) * read(data, head, 2 + (1 - second) * span, valid)
  )
}

export class PunchLab {
  left = 0
  right = 0
  private x = 0
  private y = 0
  private toX = 0
  private toY = 0
  private frame = 0
  private phase = 0
  private sweep = 0
  private lpL = 0
  private lpR = 0
  private env = 0
  private bands = [new Band(), new Band(), new Band()]
  private growl = new Growl()
  private lines: Delay[]
  private grains = Array.from({ length: 6 }, () => ({ age: 0, length: 0, lag: 0, speed: 0, pan: 0 }))
  private seed = 1
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.lines = Array.from({ length: 4 }, () => new Delay(Math.ceil(rate * 0.21)))
  }
  reset() {
    this.toX = this.toY = this.x = this.y = this.frame = this.phase = this.sweep = 0
    this.lpL = this.lpR = this.env = 0
    this.seed = 1
    this.growl.reset()
    for (const band of this.bands) band.reset()
    for (const d of this.lines) d.clear()
    for (const g of this.grains) g.length = 0
  }
  move(x: number, y: number) {
    this.toX = x
    this.toY = y
  }
  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  process(
    index: number,
    l: number,
    r: number,
    bpm: number,
    z: number,
    histL: Float32Array,
    histR: Float32Array,
    head: number,
    valid: number,
  ) {
    const rate = this.rate,
      update = !(this.frame++ & 15)
    this.x += (this.toX - this.x) * 0.003
    this.y += (this.toY - this.y) * 0.003
    const x = this.x,
      y = this.y,
      u = 0.5 + x * 0.5,
      v = 0.5 + y * 0.5
    if (index === 4) {
      // Slide between three simultaneous formants, with a little preamp
      // saturation to give even a simple bass tone harmonics to articulate.
      if (update) {
        const p = u * 4,
          i = Math.min(3, Math.floor(p))
        for (let b = 0; b < 3; b++) {
          const a = vowels[i][b],
            hz = a + (vowels[i + 1][b] - a) * (p - i)
          this.bands[b].tune(hz * 2 ** (y * 0.73), 6 + 2 * b, rate)
        }
      }
      const a = Math.tanh(l * 5),
        b = Math.tanh(r * 5)
      let sl = 0,
        sr = 0
      for (let i = 0; i < 3; i++) {
        const band = this.bands[i]
        band.process(a, b)
        sl += band.left * (1 - 0.16 * i)
        sr += band.right * (1 - 0.16 * i)
      }
      this.left = 0.14 * l + 0.54 * Math.tanh(2.5 * sl)
      this.right = 0.14 * r + 0.54 * Math.tanh(2.5 * sr)
    } else if (index === 5) {
      // Overlapping Hann grains each keep their own pitch, length and
      // stereo position until the next grain, even during a fast drag.
      let sl = 0,
        sr = 0
      for (let i = 0; i < this.grains.length; i++) {
        const g = this.grains[i]
        if (g.age >= 1 || !g.length) {
          g.age = g.length ? 0 : (i + 0.5) / 6
          g.length = rate * grainTime(x) * (0.8 + this.random() * 0.4)
          g.speed = 2 ** ((this.random() * 2 - 1) * (0.06 + v * 1.4))
          g.lag = 2 + (0.005 + this.random() * 0.19) * rate + Math.max(0, g.speed - 1) * g.length
          g.pan = (this.random() - 0.5) * 1.55
        }
        const lag = g.lag + (1 - g.speed) * g.age * g.length
        const gain = (0.5 - 0.5 * Math.cos(tau * g.age)) * clamp(2 + z * 4 - i)
        sl += read(histL, head, lag, valid) * gain * (1 - g.pan)
        sr += read(histR, head, lag, valid) * gain * (1 + g.pan)
        g.age += 1 / g.length
      }
      const scale = 0.82 / Math.sqrt(1 + 2 * z)
      this.left = 0.18 * l + sl * scale
      this.right = 0.18 * r + sr * scale
    } else if (index === 6) {
      this.phase = (this.phase + carrier(x) / rate) % 1
      const ring = Math.sin(tau * this.phase + 3.2 * v * Math.sin(tau * 3 * this.phase))
      const mod = (ring * (1 + v)) / (1 + v * Math.abs(ring))
      this.left = l * mod
      this.right = r * mod
    } else if (index === 7) {
      // Cross-coupled diffuse tails. Feed a quiet octave-up copy into
      // the room rather than pitching the entire mix.
      const lines = this.lines,
        space = (0.52 + 1.33 * u) * rate
      const a = lines[0].tap(0.0431 * space),
        b = lines[1].tap(0.0617 * space)
      const c = lines[2].tap(0.0793 * space),
        d = lines[3].tap(0.1013 * space)
      const span = rate * 0.065
      this.phase = (this.phase + 1 / span) % 1
      const shineL = shift(histL, head, valid, this.phase, span) * v
      const shineR = shift(histR, head, valid, this.phase, span) * v
      const g = 0.36 + 0.128 * z
      lines[0].write(Math.tanh(0.53 * (l + shineL) + (a + b + c + d) * g))
      lines[1].write(Math.tanh(0.53 * (r + shineR) + (a - b + c - d) * g))
      lines[2].write(Math.tanh(0.44 * (l - shineL) + (a + b - c - d) * g))
      lines[3].write(Math.tanh(0.44 * (r - shineR) + (a - b - c + d) * g))
      this.lpL += (a + c - this.lpL) * (0.18 + 0.6 * v)
      this.lpR += (b - d - this.lpR) * (0.18 + 0.6 * v)
      this.left = l * 0.28 + this.lpL * 0.85 + 0.22 * shineL
      this.right = r * 0.28 + this.lpR * 0.85 + 0.22 * shineR
    } else if (index === 8) {
      this.sweep = clamp(this.sweep + bpm / (60 * rate * riseBeats(x)))
      const span = rate * 0.049
      this.phase = (this.phase + (2 ** (this.sweep * 1.25) - 1) / span) % 1
      const a = shift(histL, head, valid, this.phase, span)
      const b = shift(histR, head, valid, this.phase, span)
      const hp = Math.min(0.7, (tau * (50 + this.sweep * (120 + 1700 * v))) / rate)
      this.lpL += (a - this.lpL) * hp
      this.lpR += (b - this.lpR) * hp
      this.env += (Math.abs(l) + Math.abs(r) - this.env) * 0.001
      const hiss = (this.random() - 0.5) * this.env * this.sweep * 0.66
      const pulse = 0.75 + 0.24 * Math.cos(tau * (this.sweep * 2 + this.sweep ** 3 * 9))
      this.left = l * 0.18 + pulse * (a - this.lpL + hiss)
      this.right = r * 0.18 + pulse * (b - this.lpR + hiss)
    } else if (index === 9) {
      this.phase = (this.phase + (0.48 + v * 4) / rate) % 1
      const wobble = rate * 0.003 * v * Math.sin(tau * this.phase)
      const k = Math.min(0.95, (tau * 3800 * 0.045 ** u) / rate)
      this.lpL += (read(histL, head, rate * 0.01 + wobble, valid) - this.lpL) * k
      this.lpR += (read(histR, head, rate * 0.01 - wobble, valid) - this.lpR) * k
      const bubble = (this.phase * 3) % 1
      if (update) this.bands[0].tune(230 + 1450 * bubble ** 2, 12, rate)
      this.bands[0].process(l, r)
      this.left = this.lpL + this.bands[0].left * v
      this.right = this.lpR + this.bands[0].right * v
    } else if (index === 10) {
      this.phase = (this.phase + (bpm * pulseRate(x)) / (60 * rate)) % 1
      const gate = 0.5 + 0.5 * Math.cos(tau * this.phase)
      if (update) this.growl.tune(0.06 + 0.94 * gate, rate)
      this.growl.process(l, r, 0.18 + 0.82 * v)
      this.left = this.growl.left * (0.24 + gate)
      this.right = this.growl.right * (0.24 + gate)
    } else {
      // Short resonant comb followed by wave folding for metallic bass fills.
      const lag = rate / combHz(x)
      const a = this.lines[0].tap(lag),
        b = this.lines[1].tap(lag * 1.014)
      const feedback = 0.58 + v * 0.39
      this.lines[0].write(Math.tanh(l + a * feedback))
      this.lines[1].write(Math.tanh(r + b * feedback))
      this.left = 0.25 * l + 0.39 * fold(a - l * 0.52, 0.22 + v * 0.73)
      this.right = 0.25 * r + 0.39 * fold(b - r * 0.52, 0.22 + v * 0.73)
    }
  }
}
