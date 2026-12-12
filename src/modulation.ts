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
]
export const filterSlot = 10,
  envelopeSlot = 14,
  pitchSlot = 18,
  volumeSlot = 19,
  panSlot = 20
export const effectSlots = [21, 24, 27, 29, 32]
export const lfoColors = ['#be98ff', '#ff93cd']
export const lfoShapes = ['Sine', 'Triangle', 'Saw', 'Square', 'Random', 'Stepper']
export interface Lfo {
  on: boolean
  shape: number
  rate: number
  depth: number
  phase: number
  smooth: number
  steps: number[]
  routes: { slot: number; amount: number }[]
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
export class Modulation {
  values = new Float32Array(destinations.length)
  cycles = [0, 0]
  output = [0, 0]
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
