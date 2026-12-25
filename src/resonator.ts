import { fastSine, fastTanh } from './basic.ts'

// State-variable bandpass with unity gain at its center frequency.
// Shared coefficients let a stereo pair sweep without detuning either side.
export class Band {
  private g = 0
  private k = 1
  private a = 1
  private l1 = 0
  private l2 = 0
  private r1 = 0
  private r2 = 0
  left = 0
  right = 0
  tune(hz: number, q: number, rate: number) {
    this.g = Math.tan(Math.PI * Math.min(0.43, hz / rate))
    this.k = 1 / q
    this.a = 1 / (1 + this.g * (this.g + this.k))
  }
  reset() {
    this.l1 = this.l2 = this.r1 = this.r2 = 0
  }
  process(l: number, r: number) {
    const bl = (this.l1 + this.g * (l - this.l2)) * this.a
    const br = (this.r1 + this.g * (r - this.r2)) * this.a
    this.l1 = 2 * bl - this.l1
    this.r1 = 2 * br - this.r1
    this.l2 += 2 * this.g * bl
    this.r2 += 2 * this.g * br
    this.left = bl * this.k
    this.right = br * this.k
  }
}

// Soft-limit the input to a sine folder to bound the number of folds on loud material.
export function fold(x: number, amount: number) {
  const turns = (x * (1.7 + 12 * amount)) / (2 * Math.PI * (1 + Math.abs(x)))
  return fastSine(turns - Math.round(turns))
}

export class Growl {
  private low = new Band()
  private high = new Band()
  left = 0
  right = 0
  reset() {
    this.low.reset()
    this.high.reset()
  }
  tune(tone: number, rate: number) {
    this.low.tune(190 * 4.5 ** tone, 4, rate)
    this.high.tune(2600 * 0.42 ** tone, 6, rate)
  }
  process(l: number, r: number, drive: number) {
    const a = fold(l * 2, drive),
      b = fold(r * 2, drive)
    this.low.process(a, b)
    this.high.process(a, b)
    this.left = l * 0.46 + 0.41 * fastTanh(a * 0.33 + this.low.left * 4 + this.high.left * 3)
    this.right = r * 0.46 + 0.41 * fastTanh(b * 0.33 + this.low.right * 4 + this.high.right * 3)
  }
}
