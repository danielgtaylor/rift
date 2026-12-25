import { Punch } from './punch.ts'
import { clamp, type RackSettings, type Effect } from './model.ts'
import { effectSlots, inaudible } from './modulation.ts'
import { fold, Growl } from './resonator.ts'
import { Glitch } from './glitch.ts'
import { fastSine, toTurns, turn } from './basic.ts'

// Whether anything can be heard in n frames. An invalid number counts, so
// that it still reaches the output and gets noticed.
function audible(L: Float64Array, R: Float64Array, n: number) {
  for (let i = 0; i < n; i++)
    if (!(Math.abs(L[i]) <= inaudible && Math.abs(R[i]) <= inaudible)) return true
  return false
}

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
  get audible() {
    const [a, b, c, d] = this.taps
    return !(Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d) <= inaudible)
  }
  // Add the room to n frames in place.
  process(L: Float64Array, R: Float64Array, n: number, size: number, damp: number, mix: number) {
    const { indices, taps } = this,
      [b0, b1, b2, b3] = this.buffers,
      keep = 0.94 - 0.84 * damp,
      gain = 0.27 + 0.212 * size
    // Read by index. Safari runs the loop several times slower when its numbers
    // come from let [a, b] = array.
    let { 0: p0, 1: p1, 2: p2, 3: p3 } = indices,
      { 0: v0, 1: v1, 2: v2, 3: v3 } = taps
    for (let i = 0; i < n; i++) {
      const l = L[i],
        r = R[i]
      v0 += (b0[p0] - v0) * keep
      v1 += (b1[p1] - v1) * keep
      v2 += (b2[p2] - v2) * keep
      v3 += (b3[p3] - v3) * keep
      const a = v0 + v1,
        c = v0 - v1,
        d = v2 + v3,
        e = v2 - v3
      b0[p0] = l + (a + d) * gain
      b1[p1] = r + (c + e) * gain
      b2[p2] = -r + (a - d) * gain
      b3[p3] = l + (c - e) * gain
      if (++p0 === b0.length) p0 = 0
      if (++p1 === b1.length) p1 = 0
      if (++p2 === b2.length) p2 = 0
      if (++p3 === b3.length) p3 = 0
      L[i] = l + (v0 + v2) * 0.53 * mix
      R[i] = r + (v1 + v3) * 0.53 * mix
    }
    indices[0] = p0
    indices[1] = p1
    indices[2] = p2
    indices[3] = p3
    taps[0] = v0
    taps[1] = v1
    taps[2] = v2
    taps[3] = v3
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
  // Frames of silence that went through since the last sound.
  private silence = 0
  constructor(rate: number) {
    this.rate = rate
  }
  // Allocate history only for enabled effects, on settings changes.
  prepare(settings: RackSettings) {
    // Whatever was switched on or off has to run for that to take hold.
    this.silence = 0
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
    this.lpf = this.rpf = 0
    this.silence = 0
  }
  private delayFrames(bpm: number) {
    const { a } = this.effects[2]
    // Safari counts frames much faster once it knows that they are integers.
    return Math.round((60 / bpm) * this.rate * (a === 3 ? 0.75 : 2 ** (2 - a))) | 0
  }
  // Whether the silence outlasts what the effects remember. That adds up, as
  // Glitch can replay the last echo of the delay: up to two seconds for Glitch,
  // one echo for the delay and less than a tenth of a second for all the others.
  asleep(bpm: number) {
    const { effects, rate, silence } = this
    return silence > rate * (effects[4].on ? 2.1 : 0.1) + (effects[2].on ? this.delayFrames(bpm) : 0)
  }
  // Pass n silent frames. Only the chorus sweep and Glitch, which follow a
  // clock of their own, move on just as they would with sound.
  skip(n: number, s: RackSettings, bpm: number, beat: number, beatStep: number) {
    const { 1: chorus, 4: glitch } = this.effects
    if (chorus.on) this.chorusPhase = (this.chorusPhase + this.chorusStep(chorus, s.chorusMode) * n) % 1
    if (glitch.on)
      for (let i = 0, at = beat; i < n; i++, at += beatStep)
        this.glitch!.process(0, 0, at, bpm, glitch, s.glitchMode ?? 'Remix', s.gateSteps)
    // The delay line stands still. A longer delay must not find what was
    // played before the silence in there.
    this.delayAge = Math.min(this.delayAge, this.silence)
  }
  // Run n frames through the chain in place, one effect after another.
  process(
    L: Float64Array,
    R: Float64Array,
    n: number,
    s: RackSettings,
    bpm: number,
    beat: number,
    beatStep: number,
  ) {
    const { effects } = this
    const sound = audible(L, R, n)
    if (!sound && this.asleep(bpm)) return this.skip(n, s, bpm, beat, beatStep)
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
      for (const id of s.fxOrder) {
        const fx = effects[id]
        if (!fx.on) continue
        if (id === 0) this.distort(L, R, n, fx, s.driveMode)
        else if (id === 1) {
          if (s.chorusMode && s.chorusMode !== 'Classic') this.juno(L, R, n, fx, s.chorusMode)
          else this.classicChorus(L, R, n, fx)
        } else if (id === 2) this.delay(L, R, n, fx, bpm)
        else if (id === 3) {
          this.roomActive = true
          this.room!.process(L, R, n, fx.a, fx.b, fx.mix)
        } else {
          const glitch = this.glitch!
          for (let i = 0, at = beat; i < n; i++, at += beatStep) {
            glitch.process(L[i], R[i], at, bpm, fx, s.glitchMode ?? 'Remix', s.gateSteps)
            L[i] = glitch.left
            R[i] = glitch.right
          }
        }
      }
    // Look for echoes inside the delay and the room. A low mix or a closed gate
    // can hide them from the output for a while.
    const ringing = (this.delayAge > 0 && this.echoing) || (this.roomActive && this.room!.audible)
    this.silence = sound || ringing ? 0 : this.silence + n
    this.frame += n
  }
  private distort(
    L: Float64Array,
    R: Float64Array,
    n: number,
    { mix, a, b }: Effect,
    mode: RackSettings['driveMode'],
  ) {
    if (mode === 'Growl') {
      const { growl } = this
      growl.tune(b, this.rate)
      for (let i = 0; i < n; i++) {
        growl.process(L[i], R[i], a)
        L[i] += (growl.left - L[i]) * mix
        R[i] += (growl.right - R[i]) * mix
      }
      return
    }
    const gain = 1 + 18 * a,
      tone = 0.08 + 0.92 * b,
      folded = mode === 'Fold'
    let { lpf, rpf } = this
    for (let i = 0; i < n; i++) {
      const l = L[i],
        r = R[i]
      lpf += ((folded ? 0.56 * fold(l, a) : saturate(l * gain)) - lpf) * tone
      rpf += ((folded ? 0.56 * fold(r, a) : saturate(r * gain)) - rpf) * tone
      L[i] = l + (lpf - l) * mix
      R[i] = r + (rpf - r) * mix
    }
    this.lpf = lpf
    this.rpf = rpf
  }
  // Phase of the sweep per frame.
  private chorusStep({ a }: Effect, mode: RackSettings['chorusMode']) {
    const hz = mode && mode !== 'Classic' ? (mode === 'Juno II' ? 1.05 : 0.43) * (0.5 + a * 2) : 0.15 + 3 * a
    return hz / this.rate
  }
  // A short, dark delay with opposed triangle sweeps. Mode II sweeps faster
  // and less deeply than mode I.
  private juno(L: Float64Array, R: Float64Array, n: number, fx: Effect, mode: 'Juno I' | 'Juno II') {
    const { rate, chorus: line } = this,
      { mix, b } = fx,
      size = line.length,
      phaseStep = this.chorusStep(fx, mode),
      depth = b * (mode === 'Juno II' ? 0.002 : 0.0035)
    let head = this.frame % size
    for (let i = 0; i < n; i++) {
      this.chorusPhase = (this.chorusPhase + phaseStep) % 1
      const wobble = (4 * Math.abs(this.chorusPhase - 0.5) - 1) * depth
      const prev = this.chorusAge ? line[(head || size) - 1] : 0
      line[head] = prev + ((L[i] + R[i]) * 0.5 - prev) * 0.54
      if (this.chorusAge++ > rate * 0.011) {
        L[i] += mix * tapDelay(line, head, rate * (0.007 + wobble))
        R[i] += mix * tapDelay(line, head, rate * (0.007 - wobble))
      }
      if (++head === size) head = 0
    }
  }
  private classicChorus(L: Float64Array, R: Float64Array, n: number, fx: Effect) {
    const { rate, chorus: line } = this,
      { mix, b } = fx,
      size = line.length,
      phaseStep = this.chorusStep(fx, 'Classic'),
      step = toTurns(phaseStep),
      depth = rate * b * 0.008,
      // Half a frame more, so that cutting off the fraction rounds the delay.
      centerL = rate * 0.016 + 0.5,
      centerR = rate * 0.019 + 0.5
    let head = this.frame % size,
      phase = toTurns(this.chorusPhase)
    this.chorusPhase += phaseStep * n
    for (let i = 0; i < n; i++) {
      phase = (phase + step) | 0
      const wobble = fastSine(phase * (1 / turn)) * depth
      line[head] = (L[i] + R[i]) * 0.5
      const dl = (centerL + wobble) | 0,
        dr = (centerR - wobble) | 0
      if (this.chorusAge >= dl) L[i] += mix * line[head < dl ? head - dl + size : head - dl]
      if (this.chorusAge >= dr) R[i] += mix * line[head < dr ? head - dr + size : head - dr]
      this.chorusAge++
      if (++head === size) head = 0
    }
  }
  // Looks at one frame per chunk. That finds any echo while it goes round.
  private get echoing() {
    const { delayL, delayR } = this,
      head = this.frame % delayL.length
    return !(Math.abs(delayL[head]) + Math.abs(delayR[head]) <= inaudible)
  }
  private delay(L: Float64Array, R: Float64Array, n: number, { mix, b }: Effect, bpm: number) {
    const { delayL, delayR } = this,
      size = delayL.length,
      length = this.delayFrames(bpm),
      feedback = b * 0.88
    let head = this.frame % size,
      tap = (head + size - length) % size
    for (let i = 0; i < n; i++) {
      const ready = this.delayAge++ >= length
      const x = ready ? delayL[tap] : 0,
        y = ready ? delayR[tap] : 0
      delayL[head] = L[i] + y * feedback
      delayR[head] = R[i] + x * feedback
      L[i] += x * mix
      R[i] += y * mix
      if (++head === size) head = 0
      if (++tap === size) tap = 0
    }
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
  private silence = 0
  constructor(rate: number) {
    this.punch = new Punch(rate)
  }
  // Whether all that a Punch gesture could still replay is silent.
  get silent() {
    return this.punch.index === -1 && this.silence > this.punch.memory
  }
  reset() {
    this.left = this.right = 0
    this.punch.reset()
    this.dcL = this.dcR = this.fromL = this.fromR = 0
    this.silence = 0
  }
  // Finish n frames in place. An effect is only ever switched between chunks.
  process(L: Float64Array, R: Float64Array, n: number, bpm: number) {
    const { punch } = this
    if (punch.index !== this.prior) {
      this.fromL = this.left
      this.fromR = this.right
      this.transition = 0
      this.prior = punch.index
    }
    const { fromL, fromR } = this
    let { dcL, dcR, transition } = this
    for (let i = 0; i < n; i++) {
      punch.process(L[i], R[i], bpm)
      // Remove DC from asymmetric tables, then de-click the punch FX switches.
      dcL += (punch.left - dcL) * 0.0014
      dcR += (punch.right - dcR) * 0.0014
      transition = Math.min(1, transition + 0.008)
      L[i] = fromL + (punch.left - dcL - fromL) * transition
      R[i] = fromR + (punch.right - dcR - fromR) * transition
    }
    this.dcL = dcL
    this.dcR = dcR
    this.transition = transition
    this.left = L[n - 1]
    this.right = R[n - 1]
    this.silence = punch.index !== -1 || audible(L, R, n) ? 0 : this.silence + n
  }
}
