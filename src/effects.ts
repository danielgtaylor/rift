import { Punch } from './punch.ts'
import { clamp, type RackSettings, type Effect } from './model.ts'
import { effectSlots } from './modulation.ts'
import { fold, Growl } from './resonator.ts'
import { Glitch } from './glitch.ts'
import { tau } from './sound.ts'

const saturate = (x: number) => x / (1 + Math.abs(x))
// A stereo feedback delay network with a normalized Hadamard mixing matrix.
class Room {
  buffers: Float32Array[]
  indices = [0, 0, 0, 0]
  taps = [0, 0, 0, 0]
  constructor(rate: number) {
    this.buffers = [0.0297, 0.0371, 0.0411, 0.0437].map((t) => new Float32Array(Math.round(t * rate)))
  }
  reset() {
    this.taps.fill(0)
    for (const buffer of this.buffers) buffer.fill(0)
  }
  process(l: number, r: number, size: number, damp: number) {
    const b = this.buffers,
      p = this.indices,
      v = this.taps
    for (let i = 0; i < 4; i++) v[i] += (b[i][p[i]] - v[i]) * (0.94 - 0.84 * damp)
    const a = v[0] + v[1],
      c = v[0] - v[1],
      d = v[2] + v[3],
      e = v[2] - v[3],
      gain = 0.27 + 0.212 * size
    b[0][p[0]] = l + (a + d) * gain
    b[1][p[1]] = r + (c + e) * gain
    b[2][p[2]] = -r + (a - d) * gain
    b[3][p[3]] = l + (c - e) * gain
    for (let i = 0; i < 4; i++) if (++p[i] === b[i].length) p[i] = 0
  }
}

function tapDelay(line: Float32Array, head: number, delay: number) {
  const whole = Math.floor(delay)
  const i = (head + line.length - whole) % line.length
  return line[i] + (line[(i || line.length) - 1] - line[i]) * (delay - whole)
}

export class Rack {
  private effects: Effect[] = []

  // Quantized divisions stay fixed when other controls are modulated.
  control(settings: RackSettings, values: Float32Array) {
    for (let i = 0; i < this.effects.length; i++) {
      const base = settings.fx[i],
        fx = this.effects[i],
        k = effectSlots[i],
        sync = i === 2 || i === 4
      fx.on = base.on
      fx.mix = clamp(base.mix + values[k] * 0.5)
      fx.a = sync ? base.a : clamp(base.a + values[k + 1] * 0.5)
      fx.b = clamp(base.b + values[k + (sync ? 1 : 2)] * 0.5)
    }
  }
  left = 0
  right = 0
  growl = new Growl()
  rate: number
  frame = 0
  chorusPhase = 0
  lpf = 0
  rpf = 0
  chorus!: Float32Array
  delayL!: Float32Array
  delayR!: Float32Array
  room?: Room
  glitch?: Glitch
  delayAge = 0
  chorusAge = 0
  roomActive = false
  constructor(rate: number) {
    this.rate = rate
  }
  // Allocate history only for enabled effects, on settings changes.
  prepare(settings: RackSettings) {
    const fx = settings.fx
    if (!this.effects.length) this.effects = fx.map((f) => ({ ...f }))
    if (settings.bypass) return
    if (fx[1].on) this.chorus ??= new Float32Array(Math.ceil(this.rate * 0.05))
    if (fx[2].on && !this.delayL) {
      this.delayL = new Float32Array(this.rate * 5)
      this.delayR = new Float32Array(this.rate * 5)
    }
    if (fx[3].on) this.room ??= new Room(this.rate)
    if (fx[4].on) this.glitch ??= new Glitch(this.rate)
  }
  reset() {
    this.glitch?.reset()
    this.growl.reset()
    this.delayAge = this.chorusAge = 0
    this.room?.reset()
    this.roomActive = false
    this.lpf = this.rpf = this.left = this.right = 0
  }
  process(l: number, r: number, s: RackSettings, bpm: number, beat: number) {
    const effects = this.effects
    const frame = this.frame++,
      rate = this.rate
    // Only read samples written since enabling the effect. No need to clear
    // five seconds of stereo delay memory on the audio thread at a toggle.
    if (s.bypass || !effects[1].on) this.chorusAge = 0
    if (s.bypass || !effects[2].on) this.delayAge = 0
    if (this.roomActive && (s.bypass || !effects[3].on)) {
      this.room!.reset()
      this.roomActive = false
    }
    if ((s.bypass || !effects[4].on) && this.glitch?.cut) this.glitch.reset()
    if (!s.bypass)
      for (let i = 0; i < 5; i++) {
        const id = s.fxOrder[i],
          fx = effects[id]
        if (!fx.on) continue
        const { mix, a, b } = fx
        if (id === 0) {
          if (s.driveMode === 'Growl') {
            if (!(frame & 15)) this.growl.tune(b, rate)
            this.growl.process(l, r, a)
            l += (this.growl.left - l) * mix
            r += (this.growl.right - r) * mix
            continue
          }
          const gain = 1 + 18 * a,
            folded = s.driveMode === 'Fold'
          this.lpf += ((folded ? 0.56 * fold(l, a) : saturate(l * gain)) - this.lpf) * (0.08 + 0.92 * b)
          this.rpf += ((folded ? 0.56 * fold(r, a) : saturate(r * gain)) - this.rpf) * (0.08 + 0.92 * b)
          l += (this.lpf - l) * mix
          r += (this.rpf - r) * mix
        } else if (id === 1) {
          const line = this.chorus,
            n = line.length,
            head = frame % n
          if (s.chorusMode && s.chorusMode !== 'Classic') {
            // A short, dark delay with opposed triangle sweeps. Mode II
            // sweeps faster and less deeply than mode I.
            const fast = s.chorusMode === 'Juno II'
            this.chorusPhase = (this.chorusPhase + ((fast ? 1.05 : 0.43) * (0.5 + a * 2)) / rate) % 1
            const wobble = (4 * Math.abs(this.chorusPhase - 0.5) - 1) * b * (fast ? 0.002 : 0.0035)
            const prev = this.chorusAge ? line[(head || n) - 1] : 0
            line[head] = prev + ((l + r) * 0.5 - prev) * 0.54
            if (this.chorusAge++ > rate * 0.011) {
              l += mix * tapDelay(line, head, rate * (0.007 + wobble))
              r += mix * tapDelay(line, head, rate * (0.007 - wobble))
            }
            continue
          }
          this.chorusPhase += (0.15 + 3 * a) / rate
          const wobble = Math.sin(tau * this.chorusPhase) * b * 0.008
          line[head] = (l + r) * 0.5
          const dl = Math.round(rate * (0.016 + wobble))
          const dr = Math.round(rate * (0.019 - wobble))
          if (this.chorusAge >= dl) l += mix * line[(head + n - dl) % n]
          if (this.chorusAge >= dr) r += mix * line[(head + n - dr) % n]
          this.chorusAge++
        } else if (id === 2) {
          const n = this.delayL.length,
            head = frame % n
          const length = Math.round((60 / bpm) * rate * (a === 3 ? 0.75 : 2 ** (2 - a)))
          const tap = (head + n - length) % n
          const ready = this.delayAge++ >= length
          const x = ready ? this.delayL[tap] : 0,
            y = ready ? this.delayR[tap] : 0
          this.delayL[head] = l + y * b * 0.88
          this.delayR[head] = r + x * b * 0.88
          l += x * mix
          r += y * mix
        } else if (id === 3) {
          this.roomActive = true
          this.room!.process(l, r, a, b)
          const v = this.room!.taps
          l += (v[0] + v[2]) * 0.53 * mix
          r += (v[1] + v[3]) * 0.53 * mix
        } else {
          this.glitch!.process(l, r, beat, bpm, fx, s.glitchMode ?? 'Remix', s.gateSteps)
          l = this.glitch!.left
          r = this.glitch!.right
        }
      }
    this.left = l
    this.right = r
  }
}

// Live Punch gestures and the final DC filter run once on the combined signal.
export class Output {
  left = 0
  right = 0
  punch: Punch
  dcL = 0
  dcR = 0
  transition = 1
  prior = -1
  fromL = 0
  fromR = 0
  constructor(rate: number) {
    this.punch = new Punch(rate)
  }
  reset() {
    this.left = this.right = 0
    this.punch.reset()
    this.dcL = this.dcR = this.fromL = this.fromR = 0
  }
  process(l: number, r: number, bpm: number) {
    if (this.punch.index !== this.prior) {
      this.fromL = this.left
      this.fromR = this.right
      this.transition = 0
      this.prior = this.punch.index
    }
    this.punch.process(l, r, bpm)
    l = this.punch.left
    r = this.punch.right
    // Remove DC from asymmetric tables, then de-click the punch FX switches.
    this.dcL += (l - this.dcL) * 0.0014
    this.dcR += (r - this.dcR) * 0.0014
    this.transition = Math.min(1, this.transition + 0.008)
    this.left = this.fromL + (l - this.dcL - this.fromL) * this.transition
    this.right = this.fromR + (r - this.dcR - this.fromR) * this.transition
  }
}
