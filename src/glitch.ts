import type { Effect, GlitchMode } from './model.ts'

// One shuffled phrase per eight divisions. The transport clock drives both
// the choice of treatment and its envelope, also during offline rendering.
const phrases = {
  Remix: ['Chop', 'Echo', 'Crush', 'Repeat', 'Chirp', 'Reverse', 'Echo', 'Dive'],
  Shred: ['Crush', 'Repeat', 'Chop', 'Reverse', 'Repeat', 'Dive', 'Chop', 'Crush'],
  Arcade: ['Chirp', 'Crush', 'Echo', 'Chirp', 'Repeat', 'Crush', 'Chirp', 'Dive'],
} as const
type Cut = (typeof phrases)[keyof typeof phrases][number]

function hash(n: number) {
  let x = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  return (x ^ (x >>> 16)) >>> 0
}

export const tranceSteps = [1, 0.7, 0, 1, 0, 0.85, 1, 0, 1, 0, 0.65, 1, 0, 1, 0.6, 0]

export class Glitch {
  left = 0
  right = 0
  cut: Cut | 'Gate' | 'Pump' | 'Trance Gate' | '' = ''
  private rate: number
  private l: Float32Array
  private r: Float32Array
  private head = 0
  private valid = 0
  private last = -1
  private mode?: GlitchMode
  private variant = 0
  private heldL = 0
  private heldR = 0
  private hold = 0
  private gate = 1

  constructor(rate: number) {
    this.rate = rate
    this.l = new Float32Array(2 * rate)
    this.r = new Float32Array(2 * rate)
  }

  get step() {
    return this.last & (this.mode === 'Trance Gate' ? 15 : 7)
  }

  reset() {
    this.valid = this.hold = 0
    this.last = -1
    this.cut = ''
    this.gate = 1
  }

  process(
    l: number,
    r: number,
    beat: number,
    bpm: number,
    fx: Effect,
    mode: GlitchMode,
    pattern = tranceSteps,
  ) {
    const speed = 2 ** (fx.a - 3)
    const clock = beat * speed
    const index = Math.floor(clock)
    const phase = clock - index
    const amount = fx.b
    if (mode !== this.mode) {
      this.reset()
      this.mode = mode
    }
    if (mode === 'Gate' || mode === 'Trance Gate' || mode === 'Pump') {
      this.cut = mode
      this.last = index
      let target = phase < amount ? 1 : 0
      if (mode === 'Trance Gate') target *= pattern[index & 15]
      if (mode === 'Pump') {
        // An imaginary kick ducks the downbeat. Recovery follows tempo.
        const recovery = Math.min(1, phase / (0.12 + 0.88 * amount))
        target = recovery * recovery * (3 - 2 * recovery)
      }
      this.gate += (target - this.gate) * 0.04
      const gain = 1 - fx.mix * (1 - this.gate)
      this.left = l * gain
      this.right = r * gain
      return
    }
    if (index !== this.last) {
      this.last = index
      // An odd stride visits each of the eight positions once, in varying order.
      const seed = hash((index >>> 3) + 103)
      this.cut = phrases[mode][(seed + index * ((seed >>> 8) | 1)) & 7]
      this.variant = hash(index + 311) / 4294967296
      this.hold = 0
    }

    this.l[this.head] = l
    this.r[this.head] = r
    const size = this.l.length
    const beatFrames = (this.rate * 60) / bpm
    const duration = beatFrames / speed
    const elapsed = phase * duration
    const fade = this.rate * 0.002
    const rnd = this.variant
    // At slow settings fit multiple gestures into the beat instead of
    // reading arbitrarily far back. A short dry crossfade masks slice seams.
    const grain = Math.min(duration, beatFrames * 0.5)
    const time = elapsed % grain
    const t = time / grain
    let mix = fx.mix * (0.55 + amount * 0.45) * Math.min(1, elapsed / fade, (duration - elapsed) / fade)
    let a = l,
      b = r
    switch (this.cut) {
      case 'Chop': {
        const count = amount < 0.32 ? 1 : rnd > 0.55 ? 4 : 2
        const open = (t * count) % 1 < 0.78 - amount * 0.55
        this.gate += ((open ? 1 : 0) - this.gate) * 0.04
        a *= this.gate
        b *= this.gate
        break
      }
      case 'Crush': {
        if (--this.hold <= 0) {
          this.hold = Math.round(1 + (this.rate / 48000) * (3 + amount * (12 + 23 * rnd)) * (1.5 - t))
          const levels = 2 ** Math.round(8 - amount * 5 - rnd)
          this.heldL = Math.round(l * levels) / levels
          this.heldR = Math.round(r * levels) / levels
        }
        a = this.heldL * 1.13
        b = this.heldR * 1.13
        break
      }
      case 'Echo': {
        const delay = Math.round(beatFrames * (rnd < 0.5 ? 0.375 : 0.75))
        if (this.valid >= delay) {
          const p = (this.head + size - delay) % size
          const q = (p + size - delay) % size
          const gain = 0.4 + 0.45 * amount
          a = l * 0.77 + this.r[p] * gain
          b = r * 0.77 + this.l[p] * gain
          if (this.valid >= delay * 2) {
            a += this.l[q] * gain * 0.38
            b += this.r[q] * gain * 0.38
          }
        }
        break
      }
      default: {
        let lag: number
        if (this.cut === 'Repeat') {
          const period = grain / (rnd < 0.45 ? 2 : amount > 0.72 ? 8 : 4)
          const cursor = time % period
          lag = time + period - cursor
          mix *= Math.min(1, cursor / fade, (period - cursor) / fade)
        } else {
          // Read the input itself with a changing playback rate. A chirp
          // accelerates into the present and cannot generate sound in silence.
          if (this.cut === 'Chirp') lag = grain * (1 - t * t) * (0.5 + amount)
          else if (this.cut === 'Reverse') lag = time * 2
          else lag = time * t * (0.28 + amount * 0.21)
          mix *= Math.min(1, time / fade, (grain - time) / fade)
        }
        if (lag <= this.valid) {
          mix *= Math.min(1, (this.valid - lag) / fade)
          const pos = (this.head + size - lag) % size
          const i = Math.floor(pos),
            f = pos - i,
            j = (i + 1) % size
          a = this.l[i] + (this.l[j] - this.l[i]) * f
          b = this.r[i] + (this.r[j] - this.r[i]) * f
        }
      }
    }
    this.head = (this.head + 1) % size
    if (this.valid < size - 1) this.valid++
    this.left = l + (a - l) * mix
    this.right = r + (b - r) * mix
  }
}
