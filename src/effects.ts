import { clamp, type Song } from './model.ts'
import { tau } from './sound.ts'

const saturate = (x: number) => x / (1 + Math.abs(x))
// A stereo feedback delay network with a normalized Hadamard mixing matrix.
class Room {
  buffers: Float32Array[]
  indices = [0, 0, 0, 0]
  taps = [0, 0, 0, 0]
  constructor(rate: number) {
    this.buffers = [0.0297, 0.0371, 0.0411, 0.0437].map((t) => new Float32Array(Math.round(t * rate)))
  }
  reset() {
    this.taps.fill(0)
    for (const buffer of this.buffers) buffer.fill(0)
  }
  process(l: number, r: number, size: number, damp: number) {
    const b = this.buffers,
      p = this.indices,
      v = this.taps
    for (let i = 0; i < 4; i++) v[i] += (b[i][p[i]] - v[i]) * (0.94 - 0.84 * damp)
    const a = v[0] + v[1],
      c = v[0] - v[1],
      d = v[2] + v[3],
      e = v[2] - v[3],
      gain = 0.27 + 0.212 * size
    b[0][p[0]] = l + (a + d) * gain
    b[1][p[1]] = r + (c + e) * gain
    b[2][p[2]] = -r + (a - d) * gain
    b[3][p[3]] = l + (c - e) * gain
    for (let i = 0; i < 4; i++) if (++p[i] === b[i].length) p[i] = 0
  }
}

export class Rack {
  left = 0
  right = 0
  punch = -1
  punchAge = 0
  rate: number
  frame = 0
  chorusPhase = 0
  lpf = 0
  rpf = 0
  chorus: Float32Array
  delayL: Float32Array
  delayR: Float32Array
  room: Room
  ringL: Float32Array
  ringR: Float32Array
  ringHead = 0
  dcL = 0
  dcR = 0
  transition = 1
  prior = -1
  fromL = 0
  fromR = 0
  crushL = 0
  crushR = 0
  gate = 1
  delayAge = 0
  chorusAge = 0
  roomActive = false
  constructor(rate: number) {
    this.rate = rate
    this.chorus = new Float32Array(Math.ceil(rate * 0.05))
    this.delayL = new Float32Array(rate * 5)
    this.delayR = new Float32Array(rate * 5)
    this.room = new Room(rate)
    this.ringL = new Float32Array(rate * 2)
    this.ringR = new Float32Array(rate * 2)
  }
  reset() {
    this.delayAge = this.chorusAge = 0
    this.room.reset()
    this.roomActive = false
    this.ringL.fill(0)
    this.ringR.fill(0)
    this.lpf = this.rpf = this.dcL = this.dcR = this.left = this.right = 0
    this.fromL = this.fromR = 0
  }
  process(l: number, r: number, s: Song, beat: number, effects: Song['fx']) {
    const frame = this.frame++,
      rate = this.rate
    // Only read samples written since enabling the effect. No need to clear
    // five seconds of stereo delay memory on the audio thread at a toggle.
    if (s.bypass || !effects[1].on) this.chorusAge = 0
    if (s.bypass || !effects[2].on) this.delayAge = 0
    if (this.roomActive && (s.bypass || !effects[3].on)) {
      this.room.reset()
      this.roomActive = false
    }
    if (!s.bypass)
      for (let i = 0; i < 5; i++) {
        const id = s.fxOrder[i],
          fx = effects[id]
        if (!fx.on) continue
        const { mix, a, b } = fx
        if (id === 0) {
          const gain = 1 + 18 * a
          this.lpf += (saturate(l * gain) - this.lpf) * (0.08 + 0.92 * b)
          this.rpf += (saturate(r * gain) - this.rpf) * (0.08 + 0.92 * b)
          l += (this.lpf - l) * mix
          r += (this.rpf - r) * mix
        } else if (id === 1) {
          const line = this.chorus,
            n = line.length,
            head = frame % n
          this.chorusPhase += (0.15 + 3 * a) / rate
          const wobble = Math.sin(tau * this.chorusPhase) * b * 0.008
          line[head] = (l + r) * 0.5
          const dl = Math.round(rate * (0.016 + wobble))
          const dr = Math.round(rate * (0.019 - wobble))
          if (this.chorusAge >= dl) l += mix * line[(head + n - dl) % n]
          if (this.chorusAge >= dr) r += mix * line[(head + n - dr) % n]
          this.chorusAge++
        } else if (id === 2) {
          const n = this.delayL.length,
            head = frame % n
          const length = Math.round((60 / s.bpm) * rate * (a === 3 ? 0.75 : 2 ** (2 - a)))
          const tap = (head + n - length) % n
          const ready = this.delayAge++ >= length
          const x = ready ? this.delayL[tap] : 0,
            y = ready ? this.delayR[tap] : 0
          this.delayL[head] = l + y * b * 0.88
          this.delayR[head] = r + x * b * 0.88
          l += x * mix
          r += y * mix
        } else if (id === 3) {
          this.roomActive = true
          this.room.process(l, r, a, b)
          const v = this.room.taps
          l += (v[0] + v[2]) * 0.53 * mix
          r += (v[1] + v[3]) * 0.53 * mix
        } else {
          const phase = beat * 2 ** (a - 3)
          this.gate += ((phase % 1 < b ? 1 : 0) - this.gate) * 0.04
          const gain = 1 - mix * (1 - this.gate)
          l *= gain
          r *= gain
        }
      }
    // Freeze the recent slice while stuttering so long holds never overwrite it.
    const n = this.ringL.length,
      pos = this.ringHead
    if (this.punch !== 0) {
      this.ringL[pos] = l
      this.ringR[pos] = r
      this.ringHead = (pos + 1) % n
    }
    if (this.punch !== this.prior) {
      this.fromL = this.left
      this.fromR = this.right
      this.transition = 0
      this.prior = this.punch
    }
    if (this.punch >= 0) {
      const age = this.punchAge++
      if (this.punch === 2) {
        if (age % 10 === 0) {
          this.crushL = Math.round(l * 26) / 26
          this.crushR = Math.round(r * 26) / 26
        }
        l = this.crushL
        r = this.crushR
      } else {
        const dur = Math.round((rate * 7.5) / s.bpm)
        const stutter = age % dur,
          reverse = age % Math.round(rate * 0.49),
          tape = clamp(age / (rate * 0.72))
        const offset =
          this.punch === 0 ? dur - stutter : this.punch === 1 ? 2 * reverse : Math.round(age * tape * 0.5)
        const tap = (((pos - offset) % n) + n) % n
        const gain =
          this.punch === 3 ? 1 - tape : this.punch === 0 ? Math.min(1, stutter / 65, (dur - stutter) / 65) : 1
        l = this.ringL[tap] * gain
        r = this.ringR[tap] * gain
      }
    }
    // Remove DC from asymmetric tables, then de-click the punch FX switches.
    this.dcL += (l - this.dcL) * 0.0014
    this.dcR += (r - this.dcR) * 0.0014
    this.transition = Math.min(1, this.transition + 0.008)
    this.left = this.fromL + (l - this.dcL - this.fromL) * this.transition
    this.right = this.fromR + (r - this.dcR - this.fromR) * this.transition
  }
}
