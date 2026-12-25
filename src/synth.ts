import {
  clamp,
  celloWave,
  guitarWave,
  jpWave,
  pianoWave,
  type Patch,
  type Track,
  type PressureCurve,
} from './model.ts'
import { Filter } from './filter.ts'
import { Bow } from './cello.ts'
import { sawWave, basicWave, noiseWave, Noise, sineWave } from './basic.ts'
import { Hammer } from './piano.ts'
import { Pick, Stack } from './guitar.ts'
import {
  Expression,
  Modulation,
  filterSlot,
  envelopeSlot,
  pitchSlot,
  panSlot,
  volumeSlot,
} from './modulation.ts'
import { wave, tau } from './sound.ts'
import { padWave } from './wavetable.ts'

const unisonOffset = 0.111
// Seven saws share the existing eight unison slots. Spread in frequency
// ratios is intentionally uneven on either side of the central pitch.
const jpSpread = [-0.11, -0.062, -0.0195, 0, 0.0199, 0.0622, 0.107]

interface Voice {
  id: string | undefined
  note: number
  velocity: number
  expression: Expression
  age: number
  gate: number
  release: number
  level: number
  bend: number
  bendStart: number
  pitch: number
  tilt: number
  glide: number
  slide: number
  slideTime: number
  fade?: boolean
  frequency: number
  phases: Float64Array
  stage: number
  progress: number
  seed: number
  stroke: number
  picks?: Pick[]
  hammers?: Hammer[]
  bows?: Bow[]
  noise?: Noise[]
}

// Source-specific excitation and decay use elapsed note time. String modes lose
// brightness as they ring, while the bell's modulator is intentionally inharmonic.
// Both decays depend only on the note's age, so one pair serves all its unison voices.
export function strikeDecay(id: number, warp: number, seconds: number) {
  switch (id) {
    case 8:
      return Math.exp(-seconds * (1.5 + warp * 7))
    case 9:
      return Math.exp(-seconds * (2 + warp * 17))
    case 12:
      return Math.exp(-seconds * (5 + warp * 17))
    case 13:
      return Math.exp(-seconds * 34)
    case 15:
      return Math.exp(-seconds * 132)
    default:
      return 1
  }
}
export function stringDecay(id: number, warp: number, seconds: number) {
  if (id === 9) return Math.exp(-seconds * (0.71 + warp * 3))
  if (id === 15) return Math.exp(-seconds * (4 + warp * 24))
  return 1
}
export function oscillator(
  id: number,
  phase: number,
  position: number,
  warp: number,
  v: Voice,
  strike: number,
  string: number,
) {
  if (id < 8 || id === 10 || id === 11 || id >= 16) return wave(id, phase, position, warp)
  const t = phase * tau
  switch (id) {
    case 8:
      return Math.sin(t + (0.13 + position * 4.6) * strike * Math.sin(t * 3.51))
    case 9:
      return wave(9, phase, position * strike, 0) * string
    case 12:
      return Math.sin(t + (0.09 + position * 3.7 * v.velocity) * strike * Math.sin(2 * t))
    case 15: {
      v.seed = (Math.imul(v.seed, 1664525) + 1013904223) | 0
      const pick = (v.seed / 2147483648) * 0.31 * strike
      const tone = position * (0.54 + 0.46 * string)
      return wave(id, phase - 0.052 * strike, tone, warp * 0.15) + pick
    }
    case 13: {
      v.seed = (Math.imul(v.seed, 1664525) + 1013904223) | 0
      const air = (v.seed / 2147483648) * position * (0.23 + strike)
      return wave(id, phase, position, warp * 0.064) + air
    }
    default:
      return wave(id, phase, position, 0)
  }
}

export class Synth {
  tables: Float32Array[] = []
  amps: Stack[]
  ampTail = 0
  ampTrace = new Float32Array(1024)
  ampHead = 0
  stroke = 0
  constructor(rate: number) {
    this.amps = [new Stack(rate), new Stack(rate)]
  }
  // Armed resampling needs a genuinely silent bus, including filter and amp
  // memory. A normal key-up still uses the instrument's release envelope.
  clearTail() {
    this.voices.length = 0
    const { left, right } = this
    left.i1 = left.i2 = left.i3 = left.i4 = 0
    right.i1 = right.i2 = right.i3 = right.i4 = 0
    this.ampTail = 0
    this.ampTrace.fill(0)
    for (const amp of this.amps) amp.reset()
  }
  left = new Filter()
  right = new Filter()
  modulation = new Modulation()
  voices: Voice[] = []
  cutoff = 0
  k = 1
  drive = 1
  g = 0
  coefficient = 0
  attack = 1
  decay = 1
  release = 1
  sustain = 0
  volL = 0
  volR = 0
  outL = 0
  outR = 0
  positions = [0, 0]
  warp = [0, 0]
  levels = [0, 0]
  private held: { note: number; velocity: number; id: string; expression: Expression }[] = []
  private lastPitch = 0
  private monoPatch?: Patch
  private sampleRate = 0
  increment = new Float64Array(16)
  pan = new Float32Array(16)
  // Make room for a new note: the quietest voice already released, else the
  // oldest with an end in sight, else the oldest held key.
  private steal() {
    let pick = -1,
      quietest = Infinity
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i]
      if (v.age < v.gate) continue
      const level = v.level * v.velocity * v.expression.gain
      if (level < quietest) {
        quietest = level
        pick = i
      }
    }
    for (let i = 0; pick < 0 && i < this.voices.length; i++) if (this.voices[i].gate !== Infinity) pick = i
    this.voices.splice(Math.max(0, pick), 1)
  }
  note(
    note: number,
    velocity: number,
    id: string,
    gate: number,
    bend: number,
    bendStart: number,
    rate: number,
    curve?: PressureCurve | null,
    patch?: Patch,
  ) {
    const mono = patch?.mode === 'Mono' || patch?.mode === 'Legato'
    const previous = mono ? this.voices.at(-1) : undefined
    // The transport hits whole samples, while a gate can end between two.
    // Adjoining clocked notes meet before render enters the release stage.
    const clocked = (id === 'seq' && previous?.id === 'seq') ||
      (id.startsWith('arp:') && previous?.id?.startsWith('arp:'))
    const live = gate === Infinity || id.startsWith('arp:')
    const connected =
      previous &&
      (previous.age < previous.gate ||
        (clocked && previous.stage !== 3 && previous.age === Math.ceil(previous.gate)))
    const legato = connected && patch?.mode === 'Legato'
    const from = connected
      ? previous.pitch * (live ? 2 ** (-previous.tilt / 12) : 1)
      : patch?.mode === 'Mono'
        ? this.lastPitch
        : 0
    const expression = new Expression(curve)
    if (mono) {
      this.monoPatch = patch
      this.sampleRate = rate
      if (gate === Infinity) this.held.push({ id, note, velocity, expression })
      if (legato) this.voices.pop()
      for (const v of this.voices) {
        v.gate = Math.min(v.gate, v.age)
        v.fade = true
      }
    }
    if (this.voices.length >= 16) this.steal()
    const phases = legato ? previous.phases : new Float64Array(16)
    if (!legato) {
      let seed = (this.stroke + 11) * 7919 + note * 149
      for (let k = 0; k < 16; k++) {
        if (patch?.oscs[k >> 3].wave === jpWave) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          phases[k] = seed / 4294967296
        } else phases[k] = (k % 8) * unisonOffset
      }
    }
    const frequency = (440 / rate) * 2 ** ((note - 69) / 12)
    const slideTime = from ? (patch?.glide ?? 0) * rate : 0
    if (mono) this.lastPitch = frequency
    this.voices.push({
      note,
      velocity,
      expression,
      id,
      age: 0,
      gate,
      release: -1,
      level: legato ? previous.level : 0,
      phases,
      bend,
      bendStart,
      frequency,
      tilt: 0,
      glide: 0,
      pitch: slideTime ? from : frequency,
      slide: slideTime ? Math.log2(from / frequency) : 0,
      slideTime,
      stage: legato ? previous.stage : 0,
      progress: legato ? previous.progress : 0,
      seed: note * 149,
      stroke: this.stroke++,
    })
    return expression
  }
  off(id?: string, tapFrames = 0) {
    if (id === undefined) {
      this.held.length = 0
      this.lastPitch = 0
    } else if (this.held.length) {
      const top = this.held.at(-1)
      this.held = this.held.filter((k) => k.id !== id)
      const back = this.held.at(-1)
      if (back && top?.id === id && this.voices.at(-1)?.id === id) {
        this.held.pop()
        const next = this.note(
          back.note,
          back.velocity,
          back.id,
          Infinity,
          0,
          0.5,
          this.sampleRate,
          null,
          this.monoPatch,
        )
        next.target = back.expression.target
      }
    }
    for (const v of this.voices) {
      if (id !== undefined && v.id !== id) continue
      // A live press and release can arrive together before the first audio block.
      // Give that tap its own gate so reusing the pointer cannot cut it short.
      if (id !== undefined && v.age === 0 && !v.level && v.gate === Infinity && tapFrames > 0) {
        v.gate = tapFrames
        v.id = undefined
      } else v.gate = Math.min(v.age, v.gate)
    }
  }
  // Resolve parameters every 16 audio frames, independently of UI refresh.
  control(p: Patch, track: Track, beat: number, rate: number, bend: number, mod: number, tilt = 0) {
    if (this.monoPatch) this.monoPatch = p
    if (this.monoPatch && (!p.mode || p.mode === 'Poly')) {
      this.held.length = 0
      this.monoPatch = undefined
      this.lastPitch = 0
    }
    this.modulation.update(p.lfos, beat, 16 / rate)
    let pressure = 0
    for (const v of this.voices) {
      v.expression.update(track.aftertouch, rate, v.age, v.gate)
      pressure = Math.max(pressure, v.expression.pressure)
    }
    this.modulation.applyPressure(track.aftertouch, pressure, rate)
    const m = this.modulation.values,
      f = p.filter,
      e = p.env
    const a = envelopeSlot
    this.attack = clamp(e.attack * 2 ** (m[a] * 5), 0.001, 2) * rate
    this.decay = clamp(e.decay * 2 ** (m[a + 1] * 4), 0.01, 3) * rate
    this.sustain = clamp(e.sustain + m[a + 2] * 0.5)
    this.release = clamp(e.release * 2 ** (m[a + 3] * 4), 0.01, 4) * rate
    let peak = 0
    for (const v of this.voices) {
      peak = Math.max(peak, v.level)
      // Freeze the sounding pitch at key-up, including tilt and aftertouch.
      if (v.age >= v.gate) continue
      const live = v.gate === Infinity || v.id?.startsWith('arp:')
      if (live || v.slideTime || v.bend || v.expression.curve) {
        if (live) v.tilt = tilt
        if (v.bend) {
          const t = clamp((v.expression.fraction(v.age, v.gate) - v.bendStart) / (1 - v.bendStart))
          v.glide = v.bend * t * t * (3 - 2 * t)
        }
        const slide = v.slideTime ? v.slide * Math.max(0, 1 - v.age / v.slideTime) : 0
        v.pitch = v.frequency * 2 ** (slide + (v.glide + v.expression.pitch + v.tilt) / 12)
      }
    }
    const c = filterSlot
    const res = clamp(f.resonance + m[c + 1] * 0.5)
    this.k =
      f.type === 5 ? 1.32 - res * 1.15 : f.type === 6 ? 7.6 * res : f.type === 7 ? 3.88 * res : 2 - 1.74 * res
    this.drive = 1 + 5 * clamp(f.drive + m[c + 2] * 0.5)
    const env = clamp(f.env + m[c + 3], -1, 1)
    this.cutoff = clamp(f.cutoff * 2 ** (env * peak * 3 + m[c] * 3 + mod), 25, rate * 0.45)
    this.g = Math.tan((Math.PI * this.cutoff) / rate)
    this.coefficient = 1 / (1 + this.g * (this.g + this.k))
    const pan = clamp(track.pan + m[panSlot], -1, 1)
    const volume = track.volume * clamp(1 + m[volumeSlot], 0, 1.6)
    this.volL = volume * (1 - Math.max(0, pan))
    this.volR = volume * (1 + Math.min(0, pan))
    for (let o = 0; o < 2; o++) {
      const osc = p.oscs[o],
        jp = osc.wave === jpWave,
        n = jp ? 7 : osc.voices,
        base = o * 5
      this.positions[o] = clamp(osc.position + m[base] * 0.5 + mod * 0.4)
      this.warp[o] = clamp(osc.warp + m[base + 1] * 0.5)
      const detune = clamp(osc.detune + m[base + 2] * 0.5)
      const tune = osc.tune + m[base + 3] * 12 + m[pitchSlot] + bend * 2
      const level = clamp(osc.level + m[base + 4] * 0.5)
      this.levels[o] = jp ? level / Math.sqrt(1 + 6 * this.positions[o] ** 2) : level / Math.sqrt(n)
      for (let i = 0; i < n; i++) {
        const k = o * 8 + i,
          spread = n === 1 ? 0 : (i * 2) / (n - 1) - 1
        if (jp) {
          const amount = 0.18 * detune + 0.82 * detune ** 4
          this.increment[k] = 2 ** (tune / 12) * (1 + jpSpread[i] * amount)
          this.pan[k] = spread * this.warp[o]
        } else {
          this.increment[k] = 2 ** (tune / 12 + spread * detune * 0.08)
          this.pan[k] = spread * (osc.wave === guitarWave ? 1 : 0.72)
        }
      }
    }
  }
  render(p: Patch, rate: number) {
    let l = 0,
      r = 0,
      guitarL = 0,
      guitarR = 0
    for (let j = this.voices.length - 1; j >= 0; j--) {
      const v = this.voices[j]
      if (v.age >= v.gate && v.stage !== 3) {
        v.release = v.level
        v.stage = 3
        v.progress = 0
      }
      if (v.stage === 0) {
        v.level = v.progress
        v.progress += 1 / this.attack
        if (v.progress >= 1) {
          v.progress = 0
          v.stage = 1
        }
      } else if (v.stage === 1) {
        v.level = this.sustain + (1 - this.sustain) * (1 - v.progress) ** 2
        v.progress += 1 / this.decay
        if (v.progress >= 1) {
          v.progress = 0
          v.stage = 2
        }
      } else if (v.stage === 2) {
        v.level = this.sustain
        v.progress = Math.min(1, v.progress + 2 / rate)
      } else {
        v.level = v.release * (1 - v.progress) ** 2
        v.progress += v.fade ? 1 / (rate * 0.003) : 1 / this.release
        if (v.progress >= 1 || v.level < 0.00001) {
          this.voices.splice(j, 1)
          continue
        }
      }
      const amp = v.level * v.velocity * 0.23 * v.expression.gain,
        panL = 1 - Math.max(0, v.expression.pan),
        panR = 1 + Math.min(0, v.expression.pan),
        seconds = v.age / rate
      for (let o = 0; o < 2; o++) {
        const osc = p.oscs[o]
        if (!osc.on) continue
        const gain = amp * this.levels[o],
          z = this.positions[o],
          warp = this.warp[o]
        const pitch =
          osc.wave === 14 ? v.pitch * (1 + z * 4 * Math.exp(-seconds * (32 + warp * 95))) : v.pitch
        if (osc.wave === jpWave) {
          for (let u = 0; u < 7; u++) {
            const idx = o * 8 + u
            const step = this.increment[idx] * pitch
            if (step < 0.5) {
              const y = gain * (u === 3 ? 1 : z) * basicWave(sawWave, v.phases[idx], 0, 0, step)
              l += y * (1 - this.pan[idx]) * panL
              r += y * (1 + this.pan[idx]) * panR
            }
            v.phases[idx] += step
          }
          continue
        }
        if (osc.wave === pianoWave || osc.wave === celloWave) {
          const source =
            osc.wave === pianoWave
              ? ((v.hammers ??= [])[o] ??= new Hammer(v.note + osc.tune))
              : ((v.bows ??= [])[o] ??= new Bow(v.note + osc.tune))
          for (let u = 0; u < osc.voices; u++) {
            const idx = o * 8 + u
            const phase = v.phases[idx] - u * unisonOffset - o * 0.29
            const signal = gain * source.read(u, phase, v.velocity, z, warp)
            l += signal * (1 - this.pan[idx]) * panL
            r += signal * (1 + this.pan[idx]) * panR
            v.phases[idx] += this.increment[idx] * pitch
          }
          continue
        }
        if (osc.wave === guitarWave) {
          const picks = (v.picks ??= [])
          const pick = (picks[o] ??= new Pick(v.note + osc.tune, v.stroke + o, v.velocity))
          for (let u = 0; u < osc.voices; u++) {
            const idx = o * 8 + u
            const phase = v.phases[idx] - u * unisonOffset - o * 0.29
            const signal = gain * pick.read(u, phase, seconds, z, warp)
            guitarL += signal * (1 - this.pan[idx]) * panL
            guitarR += signal * (1 + this.pan[idx]) * panR
            v.phases[idx] += this.increment[idx] * pitch
          }
          continue
        }
        const table = osc.wave >= padWave ? this.tables[osc.wave - padWave] : undefined
        const strike = strikeDecay(osc.wave, warp, seconds),
          string = stringDecay(osc.wave, warp, seconds)
        for (let u = 0; u < osc.voices; u++) {
          const idx = o * 8 + u
          const step = this.increment[idx] * pitch
          let sample: number
          if (osc.wave >= padWave) sample = wave(osc.wave, v.phases[idx], z, warp, table)
          else if (osc.wave === noiseWave) {
            const noise = (v.noise ??= [])
            const source = (noise[idx] ??= new Noise(v.seed + v.stroke * 7919 + idx * 104729))
            sample = source.read(z, warp)
          } else if (osc.wave >= sineWave) {
            sample = step < 0.5 ? basicWave(osc.wave, v.phases[idx], z, warp, step) : 0
          } else sample = oscillator(osc.wave, v.phases[idx], z, warp, v, strike, string)
          const signal = gain * sample
          l += signal * (1 - this.pan[idx]) * panL
          r += signal * (1 + this.pan[idx]) * panR
          v.phases[idx] += step
        }
      }
      v.age++
    }
    // Drain the cabinet after a release or source change, then idle it.
    if (guitarL || guitarR) this.ampTail = rate * 0.12
    if (this.ampTail > 0) {
      this.ampTail--
      const amp = this.amps[0].run(guitarL)
      this.ampTrace[this.ampHead] = amp
      this.ampHead = (this.ampHead + 1) % this.ampTrace.length
      l += amp
      r += this.amps[1].run(guitarR)
    }
    if (p.filter.on) {
      const a = this.left.run(l * this.drive, this.g, this.k, this.coefficient, p.filter.type)
      const b = this.right.run(r * this.drive, this.g, this.k, this.coefficient, p.filter.type)
      l = a / (1 + Math.abs(a))
      r = b / (1 + Math.abs(b))
    }
    this.outL = l * this.volL
    this.outR = r * this.volR
  }
  visual() {
    return {
      phases: this.voices.at(-1)?.phases,
      ampTrace: this.ampTail > 0 ? this.ampTrace : undefined,
      ampHead: this.ampHead,
      positions: this.positions,
      warp: this.warp,
      cycles: this.modulation.cycles,
      cutoff: this.cutoff,
      values: this.modulation.values,
      voices: this.voices.map(({ stage, progress, level, note, expression }) => ({
        stage,
        progress,
        level,
        note,
        pressure: expression.curve ? expression.pressure : 0,
      })),
    }
  }
}
