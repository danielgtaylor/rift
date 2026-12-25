import { fastTanh } from './basic.ts'
import { inaudible } from './modulation.ts'

// Topology-preserving state-variable filter. Each part owns its own stereo history.
export class Filter {
  i1 = 0
  i2 = 0
  i3 = 0
  i4 = 0
  reset() {
    this.i1 = this.i2 = this.i3 = this.i4 = 0
  }
  // Whether it has finished ringing.
  get still() {
    return Math.abs(this.i1) + Math.abs(this.i2) + Math.abs(this.i3) + Math.abs(this.i4) <= inaudible
  }
  // Filter n frames in place. The settings hold still for all of them.
  process(x: Float64Array, n: number, drive: number, g: number, k: number, a: number, type: number) {
    if (type >= 6) return this.ladder(x, n, drive, g, k, type === 6)
    const warm = type === 5,
      steep = type === 1 || warm,
      second = warm ? 1 / (1 + g * (g + 1.25)) : a
    let { i1, i2, i3, i4 } = this
    // Only the steep types use the second stage. Another type must not keep its last state forever.
    if (!steep) i3 = i4 = 0
    for (let i = 0; i < n; i++) {
      const input = warm ? fastTanh(x[i] * drive * 1.25) : x[i] * drive
      const band = a * (i1 + g * (input - i2)),
        low = i2 + g * band
      i1 = 2 * band - i1
      i2 = 2 * low - i2
      if (steep) {
        const b = second * (i3 + g * (low - i4)),
          y = i4 + g * b
        i3 = 2 * b - i3
        i4 = 2 * y - i4
        x[i] = y
      } else if (type === 2) x[i] = input - k * band - low
      else if (type === 3) x[i] = band
      else if (type === 4) x[i] = input - k * band
      else x[i] = low
    }
    this.i1 = i1
    this.i2 = i2
    this.i3 = i3
    this.i4 = i4
  }
  // Three or four trapezoidal one-poles. Solve the linear feedback path
  // at the current sample, then soften the input to the first pole.
  private ladder(x: Float64Array, n: number, drive: number, g: number, feedback: number, acid: boolean) {
    const a = g / (1 + g)
    const b = 1 - a
    const whole = 1 / (1 + feedback * a * a * a * (acid ? 1 : a)),
      lift = drive * whole,
      back = feedback * b * whole
    const gain = 1 + feedback * (acid ? 0.54 : 0.37)
    let { i1, i2, i3, i4 } = this
    if (acid) i4 = 0
    for (let i = 0; i < n; i++) {
      let state = (i1 * a + i2) * a + i3
      if (!acid) state = state * a + i4
      const input = x[i] * lift - state * back
      let out = fastTanh(input) * a + i1 * b
      i1 = 2 * out - i1
      out = a * out + i2 * b
      i2 = 2 * out - i2
      const band = out
      out = a * out + i3 * b
      i3 = 2 * out - i3
      if (acid) out += 0.82 * (band - out)
      else {
        out = a * out + i4 * b
        i4 = 2 * out - i4
      }
      x[i] = out * gain
    }
    this.i1 = i1
    this.i2 = i2
    this.i3 = i3
    this.i4 = i4
  }
}
