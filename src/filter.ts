// Topology-preserving state-variable filter. Each part owns its own stereo history.
export class Filter {
  i1 = 0
  i2 = 0
  i3 = 0
  i4 = 0
  // Three or four trapezoidal one-poles. Solve the linear feedback path
  // at the current sample, then soften the input to the first pole.
  ladder(x: number, g: number, feedback: number, acid: boolean) {
    const a = g / (1 + g)
    const b = 1 - a
    let state = (this.i1 * a + this.i2) * a + this.i3
    if (!acid) state = state * a + this.i4
    const loop = a * a * a * (acid ? 1 : a)
    const input = (x - feedback * state * b) / (1 + feedback * loop)
    let out = Math.tanh(input) * a + this.i1 * b
    this.i1 = 2 * out - this.i1
    out = a * out + this.i2 * b
    this.i2 = 2 * out - this.i2
    const band = out
    out = a * out + this.i3 * b
    this.i3 = 2 * out - this.i3
    if (acid) return (out + 0.82 * (band - out)) * (1 + feedback * 0.54)
    out = a * out + this.i4 * b
    this.i4 = 2 * out - this.i4
    return out * (1 + feedback * 0.37)
  }
  run(x: number, g: number, k: number, a: number, type: number) {
    if (type >= 6) return this.ladder(x, g, k, type === 6)
    if (type === 5) x = Math.tanh(x * 1.25)
    const band = a * (this.i1 + g * (x - this.i2)),
      low = this.i2 + g * band
    this.i1 = 2 * band - this.i1
    this.i2 = 2 * low - this.i2
    if (type === 1 || type === 5) {
      const second = type === 5 ? 1 / (1 + g * (g + 1.25)) : a
      const b = second * (this.i3 + g * (low - this.i4)),
        y = this.i4 + g * b
      this.i3 = 2 * b - this.i3
      this.i4 = 2 * y - this.i4
      return y
    }
    if (type === 2) return x - k * band - low
    if (type === 3) return band
    if (type === 4) return x - k * band
    return low
  }
}
