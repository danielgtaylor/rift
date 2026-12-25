import { tone } from './tones.ts'
import { basicWave, isBasic, sineWave } from './basic.ts'
import { drum } from './drums.ts'
import { celloWave, clamp, guitarWave, pianoWave } from './model.ts'
import { frameCount as count, padSize } from './wavetable.ts'

export const tau = Math.PI * 2
const sin = Math.sin
const size = 1024
export const sine = Float32Array.from({ length: size }, (_, i) => sin((tau * i) / size))
// The strength of harmonic k in the banks that are a stack of plain sines.
const harmonics = 36
function harmonic(type: number, k: number, z: number) {
  switch (type) {
    case 1:
      return k > 24 ? 0 : -Math.pow(0.58 + 0.41 * z, k - 1) / k
    case 9:
      // A bank of string modes. Scanning towards zero progressively damps the higher harmonics.
      return k > 24 ? 0 : (sin(k * 1.13) * z ** ((k * k - 1) * 0.023)) / k
    case 15:
      // Bridge pickup. Position moves the pickup and changes the number
      // of upper string modes that survive damping.
      return k > 32 ? 0 : (sin(k * (0.52 - 0.36 * z)) * Math.exp(-k * (0.24 - 0.213 * z))) / k
    case 16: {
      // Two peaks move in opposite directions across a pitched harmonic stack.
      if (k === 1) return 0.24
      const lower = (k - 3 - 11 * z) / 1.8
      const upper = (k - 31 + 14 * z) / 3
      return 0.38 * Math.exp(-lower * lower) + 0.21 * Math.exp(-upper * upper)
    }
    default:
      return 0
  }
}
// Each surface is periodic along x. The same wave bank drives the display and oscillator.
function frame(type: number, x: number, z: number, stack: number) {
  const t = tau * x,
    s = sin(t)
  switch (type) {
    case 0:
      return Math.tanh(
        1.25 * sin(t + 1.35 * sin(2 * t + z * 5)) +
          0.57 * sin(3 * t - z * 7) +
          0.26 * sin(6 * t + z * 9) +
          0.15 * sin(9 * t - z * 5),
      )
    case 1:
      return stack * 0.74
    case 2:
      return (
        0.58 * s +
        0.24 * sin(t * 3 + z * 6) +
        0.2 * sin(t * 5 + z * 8) +
        0.15 * z * sin(t * 11) +
        0.16 * sin(t * 2 - z * 7)
      )
    case 3:
      return sin(t + (z * 4 + 0.5) * sin(2 * t + sin(3 * t) * 0.45))
    case 4:
      return Math.tanh(7 * (s + 0.92 * z)) - 0.62 * z
    case 5:
      return Math.tanh((1 + 2 * z) * s + 0.4 * z * sin(3 * t))
    case 6:
      return Math.tanh(3 * s + 2 * z * sin(4 * t + 2 * z) + 0.35 * sin(t * 7))
    case 8:
      return sin(t + z * 3.2 * sin(3.51 * t))
    case 9:
      return stack * 0.94
    case 10:
      return (
        0.57 * s +
        0.28 * sin(2 * t) +
        0.22 * z * sin(3 * t) +
        0.16 * sin(4 * t) +
        z * 0.15 * sin(6 * t) +
        z * 0.1 * sin(8 * t)
      )
    case 11:
      return (x < 0.08 + z * 0.42 ? 1 : -1) * 0.61
    case 12:
      return sin(t + 2.9 * z * sin(2 * t))
    case 13:
      return 0.73 * s + 0.16 * z * sin(2 * t) + 0.08 * sin(3 * t) + 0.04 * z * sin(7 * t)
    case 14:
      return Math.tanh((1 + z * 0.89) * s)
    case 15:
      // A saturating preamp.
      return 0.86 * Math.tanh(2.9 * stack + 0.24 * sin(2 * t) + 0.45 * s)
    case 16:
      return Math.tanh(1.5 * stack)
    case 17: {
      const triangle = 1 - 4 * Math.abs(x - 0.5)
      const levels = 3 + Math.round(12 * z)
      return Math.round(triangle * levels) / levels
    }
    case celloWave:
      return (
        0.49 * s +
        0.25 * sin(2 * t) +
        0.18 * sin(3 * t + 0.7) +
        z * (0.28 * sin(5 * t) + 0.16 * sin(8 * t - 0.4) + 0.13 * sin(11 * t))
      )
    case pianoWave:
      return 0.62 * s + 0.24 * sin(2 * t) + z * (0.3 * sin(3 * t) + 0.12 * sin(7 * t))
    case guitarWave: {
      // Display the pickup's harmonic response from dark to bright.
      return (
        0.33 * s +
        0.42 * sin(2 * t + z * 4) +
        0.32 * sin(3 * t) +
        z * (0.27 * sin(7 * t + z * 6) + 0.16 * sin(13 * t - z * 4))
      )
    }
    case 19: {
      // Sweep the FM sidebands through a pair of moving vocal resonances.
      const growl = sin(t + (1.4 + 6 * z) * sin(2 * t + 0.68 * sin(5 * t)))
      const bite = sin(13 * t + (3 + 5 * z) * sin(t)) + 0.7 * sin(29 * t - 8 * z * sin(2 * t))
      return Math.tanh(growl * 1.7 + bite * (0.35 + 0.73 * z) * (1 + sin(2 * t)) + 0.48 * s)
    }
    default:
      return (
        0.52 * s +
        0.48 * sin(t * 5 + 3 * z * sin(t)) * (1 + sin(t * 2 + z * 5)) * 0.58 +
        0.21 * sin(8 * t - z * 7)
      )
  }
}
function build(type: number) {
  const data = new Float32Array((count + 1) * size)
  const stack = new Float64Array(size)
  for (let j = 0; j <= count; j++) {
    const z = j / count
    stack.fill(0)
    // Every harmonic is the same sine cycle read k times as fast. A cosine is a quarter turn ahead.
    for (let k = 1; k <= harmonics; k++) {
      const level = harmonic(type, k, z)
      if (!level) continue
      const phase = type === 16 && k > 1 ? 0.4 * (k % 3) : 0
      const a = level * Math.cos(phase),
        b = level * sin(phase)
      for (let i = 0; i < size; i++)
        stack[i] += a * sine[(k * i) & 1023] + b * sine[(k * i + 256) & 1023]
    }
    for (let i = 0; i < size; i++) data[j * size + i] = frame(type, i / size, z, stack[i])
  }
  return data
}
// Build a bank when a song or the page first needs it. That takes longer than an
// audio block lasts, so "wave" only reads the ones that are already here.
export const banks: Float32Array[] = []
export function waveBank(type: number): Float32Array | undefined {
  return type < sineWave ? (banks[type] ??= build(type)) : undefined
}
export function wave(type: number, x: number, z: number, warp: number, table?: Float32Array) {
  if (isBasic(type)) return basicWave(type, x, z, warp)
  x -= Math.floor(x)
  const a = (x * size) | 0
  if (type !== guitarWave) x += warp * 0.19 * sine[(a * 2) & 1023]
  const bank = table ?? banks[type]
  if (!bank) return 0
  const width = table ? padSize : size
  const i = Math.floor(x * width) & (width - 1),
    m = Math.min(z * count, count - 0.0001)
  const j = m | 0,
    f = m - j,
    k = j * width + i
  const next = j * width + ((i + 1) & (width - 1))
  const fraction = x * width - Math.floor(x * width)
  const a0 = bank[k] + (bank[next] - bank[k]) * fraction
  const a1 = bank[k + width] + (bank[next + width] - bank[k + width]) * fraction
  const y = a0 + (a1 - a0) * f
  return type === guitarWave ? 0.91 * Math.tanh(y * (0.5 + warp * warp * 4.5)) : y
}
export function makeSample(id: number, rate: number) {
  if (id >= 38) return tone(id, rate)
  if (id >= 26) return drum(id, rate)
  const group = id % 5,
    variant = Math.floor(id / 5)
  const length = [
    0.7, 0.36, 0.13, 0.34, 0.27, 1.05, 0.2, 0.45, 0.22, 0.32, 0.5, 0.5, 0.22, 0.24, 0.4, 1, 0.28, 0.75, 1.4,
    0.38,
  ][id]
  const data = new Float32Array(Math.round(rate * length))
  let seed = 441,
    low = 0,
    previous = 0,
    phase = 0
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647
    const t = i / rate,
      noise = seed / 1073741824 - 1,
      high = (noise - previous) * 0.5
    previous = noise
    low += 0.32 * (noise - low)
    let y = 0
    if (group === 0) {
      const freq =
        [51, 46.25, 60, 38][variant] + (variant === 3 ? 170 : 115) * Math.exp(-t * (variant === 3 ? 6 : 38))
      phase += (tau * freq) / rate
      y =
        Math.tanh(sin(phase) * 1.6) * Math.exp(-t * [7, 4, 10, 4][variant]) +
        0.15 * noise * Math.exp(-t * 200)
    } else if (id === 1 || id === 11) {
      y =
        0.54 * sin(tau * (176 + 21 * variant) * t + 1.8 * (1 - Math.exp(-t * 48))) * Math.exp(-t * 24) +
        (0.5 * low + 0.54 * noise) * Math.exp(-t * (id === 1 ? 13 : 9))
    } else if (id === 6 || id === 13 || id === 14) {
      const f = id === 6 ? 492 : id === 13 ? 820 : 264
      y =
        (0.61 * sin(tau * f * t + 3 * (1 - Math.exp(-t * 32))) +
          0.22 * sin(tau * f * 1.64 * t) +
          0.4 * noise * Math.exp(-t * 92)) *
        Math.exp(-t * (id === 14 ? 12 : 29))
    } else if (id === 2 || id === 7 || id === 12) {
      const metallic = (sin(t * 21342) * sin(t * 54106) + sin(t * 30077) * sin(t * 41037)) * 0.12
      y =
        (0.56 * high + metallic) *
        Math.exp(-t * (id === 2 ? 46 : id === 7 ? 10 : 19)) *
        (id === 12 ? 1 - Math.exp(-t * 85) : 1)
    } else if (id === 3 || id === 8) {
      const click = id === 3 && t < 0.031 ? t % 0.0105 : t - (id === 3 ? 0.031 : 0)
      y = (noise - low) * 0.65 * Math.exp(-click * 17) + 0.28 * sin(8100 * t) * Math.exp(-click * 48)
    } else if (id === 9) {
      y = (Math.sign(sin(3420 * t)) + Math.sign(sin(5240 * t))) * 0.22 * Math.exp(-t * 15)
    } else if (id === 18) {
      for (const f of [261.63, 311.13, 392, 466.16])
        y += 0.19 * sin(tau * t * f + 0.47 * sin(tau * t * 2 * f)) * Math.exp(-3 * t)
    } else if (id === 17) y = noise * 0.42 * Math.sin((Math.PI * t) / length)
    else {
      phase +=
        (tau *
          (id === 4 ? 220 + 450 * Math.exp(-t * 40) : 85 + (id === 19 ? 1800 : 960) * Math.exp(-t * 17))) /
        rate
      y = (sin(phase) * 0.59 + 0.23 * noise * Math.exp(-t * 155)) * Math.exp(-t * 15)
    }
    data[i] = clamp(y, -1, 1) * Math.min(1, i / 12, (data.length - i) / 120)
  }
  return data
}
