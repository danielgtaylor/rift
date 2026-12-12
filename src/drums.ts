// IDs 20–25 are reserved for recorded and imported audio in existing projects.
export const isClip = (id: number) => id >= 20 && id < 26
export const drumNames: Record<number, string> = {
  26: 'Pedal Kick',
  27: 'Steel Snare',
  28: 'Crash',
  29: 'Clang',
  30: 'Bit Kick',
  31: 'Bit Snare',
  32: 'Bit Hat',
  33: 'Scrapyard',
  34: 'Impact Kick',
  35: 'Riser',
  36: 'Crack Snare',
  37: 'Floor Tom',
}

export function drum(id: number, rate: number) {
  const length = [0.27, 0.38, 1.24, 0.47, 0.19, 0.16, 0.075, 0.164, 0.49, 1.33, 0.43, 0.48][id - 26]
  const buffer = new Float32Array(Math.round(rate * length))
  const tau = 2 * Math.PI,
    sin = Math.sin
  let phase = 0,
    seed = 417,
    previous = 0,
    held = 0
  for (let i = 0; i < buffer.length; i++) {
    const t = i / rate
    seed = (seed * 16807) % 2147483647
    const noise = seed / 1073741824 - 1
    const high = (noise - previous) * 0.5
    previous = noise
    const fall = (speed: number) => Math.exp(-speed * t)
    let y = 0
    switch (id) {
      case 26:
        // Short beater click and a tuned shell that clears before the next pedal hit.
        phase += (tau * (64 + 197 * fall(76))) / rate
        y = 0.88 * Math.tanh(1.8 * sin(phase)) * fall(17) + (0.54 * noise + 0.33 * sin(tau * 3300 * t)) * fall(232)
        break
      case 27:
        y =
          (0.64 * sin(tau * 187 * t + 2 * (1 - fall(85))) + 0.22 * sin(tau * 352 * t)) * fall(20) +
          0.64 * noise * fall(14) +
          0.22 * high * fall(8)
        break
      case 28:
        y =
          (0.53 * high + 0.13 * noise + 0.06 * (sin(18238 * t) + sin(34044 * t)) * sin(12119 * t)) *
          (0.63 * fall(3.8) + 0.37 * fall(44))
        break
      case 29:
        y =
          0.42 * noise * fall(96) +
          (0.42 * sin(3173 * t) + 0.26 * sin(7091 * t) + 0.19 * sin(15084 * t) + 0.12 * sin(27275 * t)) * fall(11)
        break
      case 30:
        phase += (74 + 268 * fall(41)) / rate
        y = (1 - 4 * Math.abs((phase % 1) - 0.5)) * fall(19)
        break
      case 33: {
        // Sample-and-hold a scraping metal strike, with progressively shorter cuts.
        if (i % Math.max(1, Math.round(rate / 5500)) === 0) {
          const metal = sin(2714 * t + 5 * sin(5120 * t)) + sin(8613 * t + 2 * sin(3720 * t))
          held = Math.round(Math.tanh(metal + noise * 1.3) * 7) / 7
        }
        y = held * (sin(tau * t * (13 + 162 * t)) > -0.4 ? 0.76 : 0.11) * fall(10)
        break
      }
      case 34:
        phase += (tau * (44 + 114 * fall(36) + 250 * fall(172))) / rate
        y = Math.tanh(2.6 * sin(phase) + 1.3 * noise * fall(104)) * fall(9.6)
        break
      case 35: {
        const rise = t / length
        phase += (tau * 174.61 * 2 ** (rise * 2)) / rate
        held += (noise - held) * (0.12 + 0.43 * rise)
        y = (0.84 * held + 0.34 * sin(phase + 3 * sin(phase * 2))) * rise ** 1.6
        break
      }
      case 36: {
        // Half-time backbeat with a descending drum head and a short clap flam.
        phase += (tau * (176 + 142 * fall(74))) / rate
        held += (noise - held) * 0.56
        const flam = t < 0.036 ? t % 0.012 : t - 0.036
        y = Math.tanh(1.72 * sin(phase) * fall(23) + held * 1.67 * Math.exp(-flam * 14)) * fall(2.1)
        break
      }
      case 37:
        phase += (tau * (99 + 51 * fall(33))) / rate
        y =
          (0.8 * sin(phase) + 0.29 * sin(1.59 * phase) + 0.13 * sin(2.16 * phase)) * fall(10) +
          (0.43 * noise + 0.12 * sin(13290 * t)) * fall(136)
        break
      default: {
        // Clocked one-bit noise with a pitched burst under the snare.
        const period = Math.max(1, Math.round(rate / (id === 31 ? 7600 : 15300)))
        if (i % period === 0) held = Math.sign(noise)
        y = id === 31 ? 0.42 * held * fall(27) + 0.41 * Math.sign(sin(1370 * t)) * fall(57) : 0.3 * held * fall(59)
      }
    }
    buffer[i] = Math.min(1, Math.max(-1, y)) * Math.min(1, i / 12, (buffer.length - i) / 144)
  }
  return buffer
}
