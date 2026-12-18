import { Hammer } from './piano.ts'
import { celloPad } from './cello.ts'

// Render single, deterministic C4 takes for the sampler. No runtime downloads.
// The key and pedal noises are unpitched accents for the quiet arrangements.
const bank: Record<number, [name: string, seconds: number]> = {
  38: ['Ice Keys', 1.25],
  39: ['Arc Welder', 0.78],
  40: ['Yah', 0.62],
  41: ['Wood Bells', 1.38],
  42: ['Rave Stab', 0.61],
  43: ['Bit Coin', 0.45],
  44: ['Pizzicato', 0.65],
  45: ['Glass Bow', 2.8],
  46: ['Harp', 1.95],
  47: ['Sea Air', 2.85],
  48: ['Pedal', 0.32],
  49: ['Felt Tap', 0.21],
  50: ['Club Kick', 0.38],
  51: ['Razor', 0.58],
  52: ['Fuzz Bow', 1.52],
  53: ['Jump Lead', 0.91],
  54: ['Slam Kick', 0.25],
  55: ['Arena Snare', 0.62],
  56: ['Torn Wire', 1.1],
  57: ['Split Clap', 0.62],
  58: ['Scrape', 0.31],
  59: ['Cello Chop', 0.4],
  60: ['Cello Arco', 1.7],
  61: ['Rave Choir', 1.16],
  62: ['Crowd Hey', 0.27],
  63: ['Spool Keys', 1.52],
  64: ['Air Lock', 0.39],
  65: ['Break Kick', 0.48],
  66: ['Pocket Snare', 0.41],
  67: ['Scratch', 0.37],
  68: ['Soul Cut', 1.13],
  69: ['Sun Keys', 1.6],
  70: ['Cup Tap', 0.82],
  71: ['Hard Kick', 0.38],
}

export const tones = Object.fromEntries(Object.entries(bank).map(([id, [name]]) => [id, name]))

function harmonic(phase: number, partial: number) {
  const k = Math.floor(partial)
  const a = Math.sin(k * phase)
  return a + (Math.sin((k + 1) * phase) - a) * (partial - k)
}

const cache = new Map<number, Float32Array>()
let cachedRate = 0
export function tone(id: number, rate: number) {
  if (cachedRate !== rate) {
    cache.clear()
    cachedRate = rate
  }
  const previous = cache.get(id)
  if (previous) return previous.slice()
  const length = bank[id][1]
  const data = new Float32Array(Math.round(length * rate))
  const tau = Math.PI * 2,
    sin = Math.sin
  let seed = id === 70 ? 927 : 599,
    air = 0,
    low = 0
  const hz = 261.625565
  const hammer = id === 63 || id === 68 ? new Hammer(60) : null
  let body = 0,
    edge = 0
  const saw = (phase: number) => (phase % 1) * 2 - 1
  for (let i = 0; i < data.length; i++) {
    const t = i / rate,
      p = tau * hz * t,
      progress = t / length
    seed = (seed * 16807) % 2147483647
    const noise = seed / 1073741824 - 1
    air += (noise - air) * (id === 70 ? 0.39 : 0.18)
    low += (air - low) * 0.018
    const decay = (speed: number) => Math.exp(-speed * t)
    let v = 0
    switch (id) {
      case 71: {
        // A fast beater over a clipped body that settles on A1.
        const phase = tau * (55 * t + 3.4 * (1 - decay(34)) + 1.4 * (1 - decay(208)))
        const hit = sin(3.7 * phase) * decay(124) + 0.49 * sin(12 * phase) * decay(182)
        const thump = sin(phase) + 0.24 * sin(2 * phase - 0.73) * decay(10) + 0.11 * sin(5 * phase) * decay(28)
        const clip = Math.tanh(3.1 * thump + 1.8 * hit)
        body += 0.23 * (clip - body)
        const y = body * 0.82 + clip * 0.18
        v = (0.78 * y + 0.37 * hit + 0.35 * sin(phase)) * Math.min(1, (length - t) * 20) * decay(6.3)
        data[i] = v
        edge = Math.max(edge, Math.abs(data[i]))
        continue
      }
      case 70: {
        // One strike on a cup rim. Keep the contact noise up front so a
        // short trim can isolate it from the ringing body.
        const tap = (0.63 * noise + 0.59 * air + 0.37 * sin(4102 * t)) * decay(218)
        const ring =
          (0.58 * sin(p - 0.16 * decay(70)) + 0.17 * sin(1.003 * p)) * decay(6.3) +
          0.36 * sin(p * 2.72) * decay(22) +
          0.25 * sin(p * 5.33) * decay(34) +
          0.136 * sin(p * 9.82) * decay(49)
        v = Math.tanh(1.42 * (tap + ring))
        break
      }
      case 69: {
        // A bright electric piano attack fades into a pair of detuned saws.
        const tine = sin(p + 1.63 * sin(2 * p) * decay(18)) + 0.41 * sin(3 * p + 0.06 * sin(29 * t))
        const strings = saw(hz * t * 0.995) + saw(hz * t * 1.005) + 0.58 * saw(hz * t * 2.001)
        const k = 1 - Math.exp((-tau * (1750 + 2500 * decay(12))) / rate)
        body += k * (strings - body)
        v =
          (0.58 * tine * decay(4.2) - 0.32 * body * decay(1.79) + 0.146 * sin(4.002 * p) * decay(6)) *
          Math.min(1, t * 178)
        break
      }
      case 61: {
        // A pop hook with open vowel formants over a unison trance stack.
        const phase = hz * t + 0.36 * decay(130) + 0.039 * sin(31 * t)
        const wide =
          saw(phase) + 0.69 * saw(phase * 1.011) + 0.69 * saw(phase * 0.989) + 0.52 * saw(phase * 2.004)
        const lower = saw(phase * 0.498) + saw(phase * 0.502)
        const mouth = 1 - decay(11)
        const chant =
          0.58 * sin(phase * tau) +
          (0.64 - 0.61 * mouth) * sin(phase * tau * 3) +
          0.38 * mouth * sin(phase * tau * 2)
        const k = 1 - Math.exp((-tau * (1350 + 4600 * decay(13))) / rate)
        body += (wide + 0.61 * lower - body) * k
        v =
          Math.tanh(0.47 * chant - 0.94 * body + 0.13 * air) * (0.56 + 0.42 * decay(14)) * (1 - progress ** 3)
        break
      }
      case 62: {
        // A synthetic crowd shout. Five voices slide together from an
        // open vowel to a narrow one, with a noisy consonant at the front.
        const close = Math.min(1, Math.max(0, (t - 0.083) * 8))
        const cycles = 220 * t + 4.3 * decay(27) - 118 * Math.max(0, t - 0.124) ** 2
        let choir = 0
        for (let k = -2; k <= 2; k++) {
          const a = tau * (cycles * (1 + k * 0.016) + 0.22 * k * k)
          choir +=
            0.32 * sin(a) +
            (0.8 - 0.66 * close) * sin(3 * a) +
            (0.14 + 0.48 * close) * sin(2 * a) +
            0.46 * sin(5 * a) +
            0.27 * sin(9 * a)
        }
        const breath = (noise - air) * decay(42) + 1.63 * air
        v = 0.84 * Math.tanh(0.31 * choir + breath) * Math.min(1, 9 * (length - t), t * 68)
        break
      }
      case 63: {
        // Piano fed back through a fluttering tape head. Let the upper
        // octave come back slightly flat and drive it into a hard ceiling.
        const clock = hz * t + 0.079 * sin(23 * t) + 0.023 * sin(63 * t)
        const key = hammer!.read(0, clock, 0.93, 0.75, 0.41)
        const returnPath = hammer!.read(1, 1.987 * clock - 49, 0.74, 0.39, 0.61)
        const hiss = (air - low) * (0.07 + 0.53 * decay(68))
        v = Math.tanh(key * 0.81 + returnPath * 0.46 + hiss + 0.07 * sin(7.023 * p) * decay(3)) * decay(0.89)
        break
      }
      case 64: {
        // Pneumatic bolt, recoil and a band of air through the valve.
        const strike = t < 0.074 ? t : t - 0.074
        const bolt = 0.53 * sin(1931 * strike) + 0.43 * sin(5053 * strike) + 0.27 * sin(11743 * strike)
        const k = 1 - Math.exp((-tau * (560 + 4100 * progress ** 2)) / rate)
        body += k * (noise - body)
        edge += k * (body - edge)
        v = Math.tanh(
          1.4 * (bolt + air) * Math.exp(-77 * strike) + 3.1 * (body - edge) * sin(Math.PI * progress) ** 0.63,
        )
        break
      }
      case 65: {
        const thud = tau * (62 * t + 2.4 * (1 - decay(47)) + 0.43 * (1 - decay(210)))
        const beater = (0.72 * air + 0.31 * sin(5.4 * thud) + 0.27 * noise) * decay(71)
        v =
          Math.tanh((1.98 * sin(thud) + 0.43 * sin(1.88 * thud)) * decay(12.3) + 1.4 * beater) +
          0.23 * low * decay(6)
        break
      }
      case 66: {
        // Papery, pitched snare and a second stick just behind the beat.
        const rim = t < 0.016 ? t : t - 0.016
        body += (noise - body) * (1 - Math.exp((-tau * 6400) / rate))
        const crack = (body - 0.57 * air - 0.43 * low) * Math.exp(-rim * 22)
        const head = sin(tau * (201 * t + 1.08 * (1 - decay(72)))) + 0.4 * sin(2240 * t)
        v = Math.tanh(2.82 * crack + 1.15 * head * decay(23) + 2.11 * (air - low) * decay(11))
        break
      }
      case 67: {
        // Moving a short piece of vinyl forward then back.
        const turn = sin(progress * tau)
        const groove = 142 * turn + 4.7 * sin(7 * turn)
        const scratch = sin(groove + sin(3 * groove)) + 0.49 * sin(4.7 * groove) + 0.38 * sin(9 * groove)
        v =
          Math.tanh(0.83 * scratch + 1.84 * air + 0.31 * noise) *
          Math.abs(Math.cos(tau * progress)) ** 0.8 *
          (1 - progress) *
          Math.min(1, 90 * t)
        break
      }
      case 68: {
        // Cut an original minor seventh from the upright, with string
        // bleed and needle noise. Stagger the attacks like a hand on keys.
        const clock = hz * t + 0.044 * sin(21 * t)
        const piano =
          hammer!.read(0, clock, 0.98, 0.61, 0.34) +
          0.77 * hammer!.read(1, clock * 1.1892 - 6.1, 0.89, 0.48, 0.66) +
          0.65 * hammer!.read(2, clock * 1.4983 - 10.1, 0.84, 0.49, 0.61) +
          0.56 * hammer!.read(3, clock * 1.7818 - 17, 0.83, 0.5, 0.6)
        const strings = celloPad(clock * 1.4983, false) * Math.min(1, t * 4)
        if (noise > 0.99955) edge = 0.32
        edge *= Math.exp(-1430 / rate)
        body +=
          (Math.tanh(0.8 * piano + 0.48 * strings + 0.146 * air + edge) - body) *
          (1 - Math.exp((-tau * 4100) / rate))
        v = body * decay(1.71)
        break
      }
      case 59:
      case 60:
        v = celloPad(hz * t, id === 59)
        break
      case 38:
        v =
          0.53 * sin(p + 0.58 * sin(2 * p) * decay(15)) * decay(3.6) +
          0.21 * sin(p * 3.01) * decay(7) +
          0.12 * sin(p * 6.98) * decay(9)
        break
      case 39: {
        const buzz = sin(p + 2.2 * sin(2 * p + 5 * decay(8))) + 0.56 * sin(5.04 * p + 4 * decay(13))
        v =
          Math.tanh(3 * buzz + noise * decay(9)) *
          (0.46 + 0.23 * Math.sign(sin(47 * t + sin(t * 79)))) *
          decay(3)
        break
      }
      case 40: {
        const vowel = 1 - decay(14)
        v =
          0.71 *
          Math.tanh(
            0.7 * sin(p) +
              0.54 * sin(2 * p) +
              vowel * sin(3 * p) +
              0.49 * sin(5 * p + 2.4 * vowel) +
              (1 - vowel) * sin(9 * p),
          ) *
          Math.min(1, t * 100) *
          decay(3.7)
        break
      }
      case 41:
        v =
          0.7 * sin(p) * decay(3.6) +
          0.28 * sin(4.02 * p) * decay(14) +
          0.14 * sin(9.3 * p) * decay(26) +
          0.37 * air * decay(100)
        break
      case 42: {
        v =
          0.34 * (saw(t * hz * 0.995) + saw(t * hz * 1.006) + saw(t * hz * 2) + 0.54 * sin(p * 3)) * decay(5)
        break
      }
      case 43:
        v = 0.39 * Math.sign(sin(p)) * (0.7 + 0.3 * Math.sign(sin(82 * t))) * decay(8)
        break
      case 44:
        v =
          (0.43 * sin(p) +
            0.18 * sin(2 * p + 0.2) +
            0.29 * sin(1.004 * p) +
            0.16 * sin(p * 3) * decay(22) +
            air * decay(55)) *
          decay(8.5)
        break
      case 45:
        v =
          (0.33 * sin(p + sin(32 * t) * 0.07) +
            0.25 * sin(p * 1.002) +
            0.12 * sin(p * 3.001) +
            0.08 * sin(p * 5.01) +
            0.06 * air) *
          Math.sin(progress * Math.PI) ** 0.8
        break
      case 46:
        v =
          0.49 * sin(p) * decay(2.2) +
          0.25 * sin(2.001 * p) * decay(3.1) +
          0.12 * sin(3.004 * p) * decay(6) +
          0.12 * sin(p * 6) * decay(14) +
          air * decay(97) * 0.47
        break
      case 47:
        v = (air * 0.48 + low * 0.9) * Math.sin(progress * Math.PI) ** 1.6 * (0.78 + 0.22 * sin(10 * t))
        break
      case 48:
        v = (low * 1.4 + 0.26 * sin(385 * t) + air * 0.21) * decay(15)
        break
      case 49:
        v = (air * 0.42 + 0.22 * sin(703 * t) + 0.07 * sin(1830 * t)) * decay(35)
        break
      case 50: {
        const phase = tau * (55 * t + 3.4 * (1 - decay(40)) + 0.52 * (1 - decay(290)))
        v = Math.tanh(2.8 * sin(phase) + 0.19 * sin(phase * 3) + noise * decay(175)) * decay(7.8)
        break
      }
      case 51: {
        // Crossfade adjacent harmonics to move the formants. Every partial
        // still cycles at an integer multiple of the key's frequency.
        const vowel = (1 - decay(48)) * (0.58 + 0.42 * sin(54 * t + 0.25))
        const mouth = harmonic(p, 2.15 + 4.6 * vowel)
        const teeth = harmonic(p, 24 - 13.6 * vowel)
        const rip = sin(33 * p + 4 * sin(5 * p)) * (0.91 - 0.48 * vowel)
        const rasp = sin(13 * p + (1 + 4.2 * vowel) * sin(6 * p + 0.94 * sin(2 * p)))
        const throat = sin(3 * p + (1.45 + 3.86 * vowel) * sin(2 * p))
        // Break the upper band into a burst of hard cuts. The root holds.
        const cut = t > 0.066 && t < 0.115 ? Math.tanh(5 * sin(91 * tau * (t - 0.066))) : 1
        const grit =
          0.55 * mouth + 0.48 * teeth + 0.9 * rasp + 0.79 * rip + throat + (noise - air) * (0.25 + decay(88))
        v =
          (0.39 * sin(p) + 0.09 * sin(2 * p) + (0.38 + 0.25 * cut) * Math.tanh(2.2 * grit)) *
          (1 - progress ** 3)
        break
      }
      case 52: {
        // A bowed, overdriven octave pair with a slow vibrato and a muted pick.
        const phase = hz * t + 0.053 * sin(tau * 4.8 * t) * (1 - decay(5))
        const string = saw(phase) + 0.54 * saw(phase * 1.006) + 0.36 * saw(phase * 1.995)
        body +=
          (string + 0.4 * air * decay(45) - body) * (1 - Math.exp((-tau * (970 + 1870 * decay(11))) / rate))
        edge += (Math.tanh(2.7 * body) - edge) * (1 - Math.exp((-tau * 2250) / rate))
        v = (edge * 0.64 + 0.14 * sin(2 * p)) * Math.min(1, 0.28 + t * 43) * decay(1.5)
        break
      }
      case 53: {
        // Short pitch scoop into a stack of detuned saws and an octave pulse.
        const phase = hz * t + 0.83 * decay(98)
        const stack = saw(phase) + 0.67 * saw(phase * 1.011) + 0.67 * saw(phase * 0.989)
        const brassy = stack + 0.39 * Math.tanh(5 * sin(phase * 2 * tau))
        body += (brassy - body) * (1 - Math.exp((-tau * (1300 + 4900 * decay(10))) / rate))
        v = 0.77 * Math.tanh(body * 1.15) * decay(2.8)
        break
      }
      case 54: {
        // Overshoot, a short low thump, then clear the way for the sub.
        const phase = tau * (51 * t + 3.6 * (1 - decay(35)) + 1.15 * (1 - decay(249)))
        const click = (0.85 * noise + 0.48 * sin(4 * phase)) * decay(151)
        v = Math.tanh(2.8 * sin(phase) + 0.48 * sin(2 * phase) + click) * decay(9.8) + click * 0.52
        break
      }
      case 55: {
        // A big drum head with two slightly delayed handclaps and a room tail.
        const phase = tau * (186 * t + 2.45 * (1 - decay(58)))
        const shell = (sin(phase) + 0.32 * sin(1.58 * phase)) * decay(14.5)
        const clap = t < 0.032 ? t % 0.016 : t - 0.032
        const snap = (air * 2 + (noise - air) * 0.52) * Math.exp(-clap * 31)
        v = Math.tanh(1.74 * shell + 1.31 * snap + (air - low) * 1.13 * decay(6))
        break
      }
      case 56: {
        // A pair of overdriven strings through a sweeping low-pass. Pinch
        // the attack into short grains before it opens into a sustained note.
        const phase = hz * t + 0.065 * sin(tau * 5 * t) * (1 - decay(5))
        const bow = saw(phase) + 0.82 * saw(phase * 0.991) + 0.48 * saw(phase * 2.006)
        const scrape = sin(3 * p + 2.8 * sin(2 * p)) + air * 1.2
        const tone = Math.tanh(3.4 * bow + 1.65 * scrape)
        const cutoff = 1150 + 3400 * decay(12) + 1500 * sin(10 * t) ** 2
        const k = 1 - Math.exp((-tau * cutoff) / rate)
        body += (tone - body + 1.6 * (body - edge)) * k
        edge += (body - edge) * k
        const chop = 1 - 0.77 * decay(8) * Math.max(0, sin(137 * t - 2))
        v = Math.tanh(edge * 1.8) * 0.78 * chop * decay(0.89)
        break
      }
      case 57: {
        // Spread the noise across three flams. The stick and shell hit
        // together and the room tail cuts out sharply behind the clap.
        const snap = t < 0.026 ? t % 0.013 : t - 0.026
        const shell = sin(tau * (193 * t + 1.3 * (1 - decay(130))))
        body += (noise - body) * (1 - Math.exp((-tau * 7200) / rate))
        const wire = body - air
        const tail = 1 - Math.min(1, Math.max(0, (t - 0.19) / 0.055))
        v = Math.tanh(
          1.52 * shell * decay(22) +
            2.85 * wire * Math.exp(-snap * 24) +
            1.98 * (air - low) * decay(5) * tail +
            0.48 * wire * decay(7),
        )
        break
      }
      case 58: {
        // Dragged metal with a decelerating sample clock.
        if (i % Math.max(1, Math.floor(rate / (1700 + 12500 * decay(21)))) === 0)
          edge = Math.round((air + 0.32 * sin(14843 * t + 3 * sin(5734 * t))) * 12) / 12
        v = (edge - low + 0.29 * noise * decay(36)) * (0.8 + 0.51 * sin(113 * t)) * decay(12)
        break
      }
    }
    data[i] = Math.max(-1, Math.min(1, v)) * Math.min(1, i / 20, (data.length - i) / (rate * 0.022))
  }
  if (id === 71) {
    const gain = 0.99 / edge
    for (let i = 0; i < data.length; i++) data[i] *= gain
  }
  cache.set(id, data)
  return data.slice()
}
