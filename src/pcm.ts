// Recordings are packed without loss. Each sample is predicted from the eight
// before it, and only the differences are stored, as text that needs no escapes.
// "high" has a character for the upper bits of each difference. "low" has the
// bits below them, five to a character. "shifts" says how many those are, for
// 64 samples at a time. Most characters are then near the middle of a small
// alphabet, which is what the web server's gzip needs to make them small.
// tools/pack.mjs writes this format.
export interface Packed {
  shifts: string
  high: string
  low: string
}
export interface Take {
  length: number
  predictor: number[]
}

// The takes of a file share its text, so read them in the order they are listed.
export function unpacker({ shifts, high, low }: Packed) {
  let group = 0,
    start = 0,
    used = 0
  return ({ length, predictor }: Take) => {
    const data = new Int16Array(length)
    const [a, b, c, d, e, f, g, h] = predictor
    let p = 0,
      q = 0,
      r = 0,
      s = 0,
      t = 0,
      u = 0,
      v = 0,
      w = 0
    let shift = 0,
      spare = 0,
      bits = 0,
      at = used
    for (let i = 0; i < length; i++) {
      if (i % 64 === 0) shift = shifts.charCodeAt(group + i / 64) - 35
      while (bits < shift) {
        spare = (spare << 5) | (low.charCodeAt(at++) - 35)
        bits += 5
      }
      bits -= shift
      const difference = ((high.charCodeAt(start + i) - 63) << shift) | (spare >> bits)
      spare &= (1 << bits) - 1
      const sum = a * p + b * q + c * r + d * s + e * t + f * u + g * v + h * w
      w = v
      v = u
      u = t
      t = s
      s = r
      r = q
      q = p
      p = data[i] = (sum >> 12) + difference
    }
    group += Math.ceil(length / 64)
    start += length
    used = at
    return data
  }
}
