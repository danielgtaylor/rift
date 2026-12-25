import type { PressureCurve } from './model.ts'

// Knobs, LFOs and pressure move once every 16 frames and hold still between.
// So sound is rendered in chunks of at most this many frames.
export const chunkFrames = 16

// -120 dB. Once everything stays below this, there is nothing left to work out.
export const inaudible = 1e-6

// Control slots are shared by the renderer, the routing menu and the audio engine.
// Keep the order stable for saved projects.
export const destinations = [
  'A · Position',
  'A · Warp',
  'A · Detune',
  'A · Tune',
  'A · Level',
  'B · Position',
  'B · Warp',
  'B · Detune',
  'B · Tune',
  'B · Level',
  'Cutoff',
  'Resonance',
  'Drive',
  'Env amount',
  'Attack',
  'Decay',
  'Sustain',
  'Release',
  'Pitch',
  'Volume',
  'Pan',
  'Distortion · Mix',
  'Distortion · Drive',
  'Distortion · Tone',
  'Chorus · Mix',
  'Chorus · Speed',
  'Chorus · Depth',
  'Delay · Mix',
  'Delay · Feedback',
  'Reverb · Mix',
  'Reverb · Size',
  'Reverb · Damping',
  'Glitch · Mix',
  'Glitch · Gate',
  'Vibrato',
]
export const filterSlot = 10,
  envelopeSlot = 14,
  pitchSlot = 18,
  volumeSlot = 19,
  panSlot = 20
export const effectSlots = [21, 24, 27, 29, 32]
export const vibratoSlot = destinations.length - 1
export const lfoColors = ['#be98ff', '#ff93cd', '#64e5d2']
export interface ModSource {
  on: boolean
  routes: { slot: number; amount: number }[]
}
export const lfoShapes = ['Sine', 'Triangle', 'Saw', 'Square', 'Random', 'Stepper']
export interface Lfo extends ModSource {
  shape: number
  rate: number
  depth: number
  phase: number
  smooth: number
  steps: number[]
  seed: number
}
export function lfo(slot = -1, depth = 0.5, rate = 2, shape = 0, seed = 1): Lfo {
  return {
    on: true,
    shape,
    rate,
    depth,
    phase: 0,
    smooth: 0.025,
    seed,
    steps: [1, -0.5, 0.25, -0.8, 0.65, -0.15, 0.45, -0.65],
    routes: slot < 0 ? [] : [{ slot, amount: 1 }],
  }
}
// The random signal changes every cycle. Hashing the absolute step makes the
// graph, realtime signal and offline render agree, even after a seek.
export function lfoValue(l: Lfo, cycle: number) {
  const x = cycle + l.phase,
    u = x - Math.floor(x)
  switch (l.shape) {
    case 0:
      return Math.sin(u * Math.PI * 2)
    case 1:
      return 1 - 4 * Math.abs(u - 0.5)
    case 2:
      return u * 2 - 1
    case 3:
      return u < 0.5 ? 1 : -1
    case 4: {
      let k = Math.imul(Math.floor(x * 8) + l.seed * 7919, 0x45d9f3b)
      k = Math.imul(k ^ (k >>> 16), 0x45d9f3b)
      return (k ^ (k >>> 16)) / 2147483648
    }
    default:
      return l.steps[Math.floor(u * l.steps.length)]
  }
}
function smoothPressure(value: number, target: number, rate: number) {
  const delta = target - value
  return Math.abs(delta) < 0.00001 ? target : value + delta * Math.min(1, (chunkFrames / rate) * 145)
}
// Note-specific routes stay on the voice, including during a release.
// Shared controls (filter, oscillator settings and racks) follow the
// strongest held contact on this track.
export class Expression {
  curve?: PressureCurve | null
  private next = 0
  // Generated notes follow the parent gesture from its original start.
  offset = 0
  span = 0
  fraction(frame: number, gate: number) {
    return (this.offset + frame) / Math.max(1, this.span || gate)
  }
  constructor(curve?: PressureCurve | null) {
    this.curve = curve
  }
  target = 0
  pressure = 0
  gain = 1
  pitch = 0
  pan = 0
  read(frame: number, gate: number) {
    // Advance once per recorded point, then smooth just like live pressure.
    if (frame >= gate) this.target = 0
    else if (this.curve) {
      const position = this.fraction(frame, gate)
      while (this.next < this.curve.length && this.curve[this.next][0] <= position)
        this.target = this.curve[this.next++][1]
    }
    return this.target
  }
  update(source: ModSource, rate: number, frame: number, gate: number) {
    this.pressure = smoothPressure(this.pressure, this.read(frame, gate), rate)
    const age = frame / rate
    this.gain = 1
    this.pitch = this.pan = 0
    if (!source.on || !this.pressure) return
    for (const r of source.routes) {
      const v = r.amount * this.pressure
      if (r.slot === volumeSlot) this.gain = 1 + v
      if (r.slot === panSlot) this.pan = v
      if (r.slot === pitchSlot) this.pitch += v * 2
      if (r.slot === vibratoSlot) this.pitch += v * 0.7 * Math.sin(age * 2 * Math.PI * 5.6)
    }
  }
}

export class Modulation {
  values = new Float32Array(destinations.length)
  cycles = [0, 0]
  output = [0, 0]
  pressure = 0
  chordTarget = 0
  private chordPressure = 0
  // Forget the smoothed history. The next update rebuilds everything else.
  reset() {
    this.output.fill(0)
    this.pressure = this.chordTarget = this.chordPressure = 0
  }
  applyPressure(source: ModSource, pressure: number, rate: number) {
    this.chordPressure = smoothPressure(this.chordPressure, this.chordTarget, rate)
    this.chordTarget = 0
    pressure = Math.max(pressure, this.chordPressure)
    this.pressure = pressure
    if (!source.on || !pressure) return
    for (const r of source.routes) {
      if (r.slot === volumeSlot || r.slot === pitchSlot || r.slot === vibratoSlot || r.slot === panSlot)
        continue
      this.values[r.slot] += r.amount * pressure
    }
  }
  update(lfos: Lfo[], beat: number, seconds: number) {
    this.values.fill(0)
    for (let i = 0; i < lfos.length; i++) {
      const l = lfos[i]
      const cycle = (this.cycles[i] = beat * 2 ** (l.rate - 3))
      const alpha = l.smooth === 0 ? 1 : 1 - Math.exp(-seconds / (l.smooth * 0.04))
      this.output[i] += (lfoValue(l, cycle) - this.output[i]) * alpha
      if (!l.on) continue
      for (const route of l.routes) this.values[route.slot] += route.amount * l.depth * this.output[i]
    }
  }
}
