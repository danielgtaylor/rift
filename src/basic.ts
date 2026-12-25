// Persisted IDs follow the original bank. The menu can show this group first.
export const basicShapes = ['Sine', 'Triangle', 'Saw', 'Square', 'Pulse', 'Basic Morph', 'Noise']
export const sineWave = 22
export const triangleWave = 23
export const sawWave = 24
export const squareWave = 25
export const pulseWave = 26
export const morphWave = 27
export const noiseWave = 28
export const jpWave = 29
export const isBasic = (id: number) => id >= sineWave && id <= noiseWave
export const pulseWidth = (position: number) => 0.05 + 0.45 * position
export const basicPosition = (id: number) => (id === pulseWave ? 4 / 9 : 0)
export const holdSamples = (hold: number) => 1 + Math.round(63 * hold * hold)

// Smooth each discontinuity over two samples (polyBLEP). A zero step gives
// the ideal shape for the editor. Audio uses the actual detuned phase step.
function edge(x: number, step: number) {
  if (x < step) return -((1 - x / step) ** 2)
  if (x > 1 - step) return (1 + (x - 1) / step) ** 2
  return 0
}
function pulse(x: number, width: number, step: number) {
  const falling = x < width ? x - width + 1 : x - width
  // Remove the DC offset even for narrow pulses.
  return ((x < width ? 2 : 0) - 2 * width + edge(x, step) - edge(falling, step)) / (2 - 2 * width)
}
// Bending the phase inside a flat pulse would be inaudible. Fold in a
// second pulse an octave up instead, fading it out near Nyquist.
function warpPulse(x: number, width: number, step: number, warp: number) {
  const base = pulse(x, width, step)
  if (!warp || step >= 0.25) return base
  const folded = pulse((2 * x) % 1, width, step * 2)
  return base + (folded - base) * warp * Math.min(0.5, 2 - step * 8)
}
function triangle(x: number) {
  return x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4
}
export function basicWave(id: number, phase: number, position: number, warp: number, step = 0) {
  if (id === noiseWave) return noisePreview(phase, position, warp)
  // On the four fixed shapes, Position rotates the phase relative to the other oscillator.
  if (id <= squareWave) phase += position
  const cycle = phase - Math.floor(phase)
  if (id === squareWave) return warpPulse(cycle, 0.5, step, warp)
  if (id === pulseWave) return warpPulse(cycle, pulseWidth(position), step, warp)
  const x = warp ? cycle + 0.075 * warp * Math.sin(4 * Math.PI * cycle) : cycle
  if (id === sineWave) return Math.sin(2 * Math.PI * x)
  if (id === triangleWave) return triangle(x)
  if (id === sawWave) return 1 - 2 * x + edge(x, step)

  // Keep the fundamentals in phase so the sound stays strong between shapes.
  const scan = position * 3
  if (scan < 1) return (1 - scan) * Math.sin(2 * Math.PI * x) + scan * triangle(x)
  const saw = 1 - 2 * x + edge(x, step)
  if (scan < 2) return (2 - scan) * triangle(x) + (scan - 1) * saw
  return (3 - scan) * saw + (scan - 2) * warpPulse(cycle, 0.5, step, warp)
}

// Within a chunk, phases are 32-bit integers. They wrap by themselves, and their
// top bits are the place in a table. Every chunk starts from the exact phase, so
// the rounding never adds up.
export const turn = 2 ** 32
export const toTurns = (phase: number) => ((phase - Math.floor(phase)) * turn) | 0
// The sine of -0.5 to 0.5 turns, within 1e-8.
export function fastSine(x: number) {
  if (x > 0.25) x = 0.5 - x
  else if (x < -0.25) x = -0.5 - x
  const q = x * x
  return (
    x *
    ((((39.535803992551976 * q - 76.54965545633958) * q + 81.6009981292214) * q - 41.34165492827367) * q +
      6.283185159606627)
  )
}
// Math.tanh within 0.0001. This ratio of polynomials reaches 1 at 4.97.
export function fastTanh(x: number) {
  if (x > 4.97) x = 4.97
  else if (x < -4.97) x = -4.97
  const q = x * x
  return (x * (((q + 378) * q + 17325) * q + 135135)) / (((28 * q + 3150) * q + 62370) * q + 135135)
}

// Seven parallel one-pole low passes, four times farther up the spectrum
// and half the gain at each stage, approximate a 3 dB/octave pinking filter.
const poles = Float64Array.from({ length: 7 }, (_, i) => 1 - Math.exp(-0.00025 * 4 ** i))
export class Noise {
  private seed: number
  private low = new Float64Array(poles.length)
  private remaining = 0
  white = 0
  pink = 0
  constructor(seed: number) {
    this.seed = seed
  }
  read(color: number, hold: number) {
    if (this.remaining-- <= 0) {
      this.remaining = holdSamples(hold) - 1
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0
      const white = (this.white = this.seed / 2147483648)
      let sum = 0.5 * white
      for (let i = 0; i < poles.length; i++) {
        this.low[i] += poles[i] * (white - this.low[i])
        sum += (64 >> i) * this.low[i]
      }
      this.pink = sum * 0.265 // Match the RMS of the unfiltered signal.
    }
    return this.white + color * (this.pink - this.white)
  }
}

// The graph scans a short, repeatable excerpt. Live voices never loop it.
const preview = new Noise(731)
const white = new Float32Array(1024)
const pink = new Float32Array(1024)
for (let i = 0; i < white.length; i++) {
  white[i] = preview.read(0, 0)
  pink[i] = preview.pink
}
function noisePreview(x: number, color: number, hold: number) {
  const i = Math.floor((x - Math.floor(x)) * white.length / holdSamples(hold))
  return white[i] + color * (pink[i] - white[i])
}
