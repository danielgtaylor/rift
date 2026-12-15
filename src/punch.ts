import { clamp } from './model.ts'

export const axes = [
  ['Rate', 'Pitch'],
  ['Slice', 'Speed'],
  ['Hold', 'Crush'],
  ['Brake', 'Scratch'],
]
const division = (x: number) => 32 * 2 ** Math.round(x * 2)
const slice = (x: number) => 0.49 + 0.35 * x
const hold = (x: number) => Math.round(10 * 4 ** x)
const levels = (y: number) => Math.round(26 * 8 ** -y)
const brake = (x: number) => 0.72 * 3 ** x
const signed = (n: number) => (n > 0 ? '+' : '') + n
export function punchValues(index: number, x: number, y: number) {
  switch (index) {
    case 0:
      return ['1/' + division(x), signed(Math.round(y * 12)) + ' st']
    case 1:
      return [Math.round(slice(x) * 1000) + ' ms', (2 ** y).toFixed(2) + '×']
    case 2:
      return [hold(x) + '×', levels(y) + ' levels']
    default:
      return [brake(x).toFixed(2) + ' s', signed(Math.round(y * 100)) + '%']
  }
}

// Punch gestures are transient performance controls. Only a new press restarts
// the playback head. Moves adjust the current gesture, even outside the pad.
export class Punch {
  index = -1
  left = 0
  right = 0
  private rate: number
  private l: Float32Array
  private r: Float32Array
  private head = 0
  private valid = 0
  private age = 0
  private cursor = 0
  private speed = 1
  private target = 1
  private length = 0
  private loop = 0
  private quant = 26
  private countdown = 0
  private frozen = false
  constructor(rate: number) {
    this.rate = rate
    this.l = new Float32Array(rate * 3)
    this.r = new Float32Array(rate * 3)
  }
  reset() {
    this.valid = 0
    this.l.fill(0)
    this.r.fill(0)
    this.press(-1)
  }
  press(index: number) {
    this.index = index
    this.age = this.cursor = this.countdown = 0
    this.speed = 1
    this.loop = 0
    this.frozen = index === 0
    this.move(index, 0, 0)
  }
  move(index: number, x: number, y: number) {
    if (index !== this.index) return
    switch (index) {
      case 0:
        this.length = (240 * this.rate) / division(x)
        this.target = 2 ** (Math.round(y * 12) / 12)
        break
      case 1:
        this.length = slice(x) * this.rate
        this.target = 2 ** y
        break
      case 2:
        this.length = hold(x)
        this.quant = levels(y)
        break
      case 3:
        this.length = brake(x) * this.rate
        this.target = y * 1.5
        break
    }
  }
  process(l: number, r: number, bpm: number) {
    const n = this.l.length,
      pos = this.head
    if (!this.frozen) {
      this.l[pos] = l
      this.r[pos] = r
      this.head = (pos + 1) % n
      if (this.valid < n) this.valid++
    }
    if (this.index === -1) {
      this.left = l
      this.right = r
      return
    }
    if (this.index === 2) {
      if (--this.countdown <= 0) {
        this.countdown = this.length
        this.left = Math.round(l * this.quant) / this.quant
        this.right = Math.round(r * this.quant) / this.quant
      }
      return
    }
    let lag: number, gain: number
    if (this.index === 3) {
      // Brake into a frozen platter. Dragging vertically can spin it again
      // in either direction, even after a long stop.
      const progress = clamp(this.age++ / this.length)
      const target = 1 - progress + this.target
      this.speed += (target - this.speed) * 0.008
      this.cursor += (this.frozen ? 0 : 1) - this.speed
      if (!this.frozen) this.cursor = Math.max(0, this.cursor)
      gain = clamp(Math.abs(this.speed))
      if (this.frozen) {
        const span = Math.max(1, this.valid - 2)
        if (this.cursor < 1) this.cursor += span
        if (this.cursor > span + 1) this.cursor -= span
        gain *= clamp(Math.min(this.cursor - 1, span + 1 - this.cursor) / 65)
      } else if (progress === 1 || this.speed <= 0) this.frozen = true
      lag = this.cursor
    } else {
      // Apply a new division at the next slice, without jumping mid-wave.
      if (this.cursor >= this.loop) {
        this.cursor -= this.loop
        this.loop = this.index === 0 ? this.length / bpm : this.length
        this.age = 0
      }
      const dur = this.loop
      this.speed += (this.target - this.speed) * 0.008
      lag = this.index === 0 ? Math.max(1, dur - this.cursor) : this.age++ + this.cursor
      gain = Math.min(1, this.cursor / 65, (dur - this.cursor) / 65)
      this.cursor += this.speed
    }
    const at = (pos + n - lag) % n,
      i = Math.floor(at),
      f = at - i,
      j = (i + 1) % n
    this.left = (this.l[i] + (this.l[j] - this.l[i]) * f) * gain
    this.right = (this.r[i] + (this.r[j] - this.r[i]) * f) * gain
  }
}
