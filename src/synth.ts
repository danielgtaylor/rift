import {
  clamp,
  celloWave,
  guitarWave,
  jpWave,
  pianoWave,
  type Osc,
  type Patch,
  type Track,
  type PressureCurve,
} from './model.ts'
import { Filter } from './filter.ts'
import { Bow } from './cello.ts'
import { basicWave, fastSine, noiseWave, Noise, sineWave, toTurns, turn } from './basic.ts'
import { Hammer } from './piano.ts'
import { Pick, Stack } from './guitar.ts'
import {
  Expression,
  Modulation,
  chunkFrames,
  filterSlot,
  envelopeSlot,
  pitchSlot,
  panSlot,
  volumeSlot,
} from './modulation.ts'
import { wave, banks, sine, tau } from './sound.ts'
import { padWave, padSize, frameCount } from './wavetable.ts'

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
  switch (id) {
    case 9:
      return wave(9, phase, position * strike, 0) * string
    case 15: {
      v.seed = (Math.imul(v.seed, 1664525) + 1013904223) | 0
      const pick = (v.seed / 2147483648) * 0.31 * strike
      const tone = position * (0.54 + 0.46 * string)
      return wave(id, phase - 0.052 * strike, tone, warp * 0.15) + pick
    }
    default:
      return wave(id, phase, position, 0)
  }
}

// One chunk of one synth at a time is worked out in here. First the sum of its
// voices, with strings apart as they go through the guitar amp.
const sumL = new Float64Array(chunkFrames)
const sumR = new Float64Array(chunkFrames)
const stringsL = new Float64Array(chunkFrames)
const stringsR = new Float64Array(chunkFrames)
// Then the voice being added: its level on each frame, and the phase step and
// stereo gain of each unison copy.
const envelope = new Float64Array(chunkFrames)
const steps = new Float64Array(8)
const gainL = new Float64Array(8)
const gainR = new Float64Array(8)

// Waves that are nothing but their bank: no decay, noise or recording.
const isPlain = (id: number) => id < 8 || id === 10 || id === 11 || id === 16 || id === 17 || id === 19
// The same sound as wave(), with everything that holds still for the chunk
// worked out beforehand.
function addTable(
  n: number,
  phases: Float64Array,
  first: number,
  copies: number,
  bank: Float32Array,
  size: number,
  position: number,
  warp: number,
) {
  const scan = Math.min(position * frameCount, frameCount - 0.0001),
    row = scan | 0,
    blend = scan - row,
    here = row * size,
    next = here + size,
    mask = size - 1,
    bend = warp * 0.19
  // The top bits of a phase are the point in the bank, the others lie between.
  const bits = size === 1024 ? 22 : 25,
    rest = (1 << bits) - 1,
    scale = 1 / (1 << bits),
    sway = bend * turn
  for (let u = 0; u < copies; u++) {
    const step = toTurns(steps[u]),
      l = gainL[u],
      r = gainR[u]
    let phase = toTurns(phases[first + u])
    for (let i = 0; i < n; i++) {
      const at = (phase + sway * sine[((phase >>> 22) * 2) & 1023]) | 0
      const a = at >>> bits,
        b = (a + 1) & mask,
        f = (at & rest) * scale
      const p = bank[here + a],
        q = bank[next + a]
      const low = p + (bank[here + b] - p) * f
      const high = q + (bank[next + b] - q) * f
      const y = (low + (high - low) * blend) * envelope[i]
      sumL[i] += y * l
      sumR[i] += y * r
      phase = (phase + step) | 0
    }
    phases[first + u] += steps[u] * n
  }
}

function addSaws(n: number, phases: Float64Array, first: number, copies: number) {
  for (let u = 0; u < copies; u++) {
    const l = gainL[u],
      r = gainR[u]
    // A saw above half the sample rate stays silent, but keeps its place.
    if (steps[u] < 0.5) {
      const step = toTurns(steps[u]),
        speed = 1 / steps[u]
      let phase = toTurns(phases[first + u])
      for (let i = 0; i < n; i++) {
        // Falls from 1 to -1 around the jump at 0, which is smoothed over two
        // samples (polyBLEP).
        const x = phase * (1 / turn)
        let side = 1
        const near = 1 - Math.abs(x) * speed
        if (near > 0) side -= near * near
        const y = ((phase < 0 ? -side : side) - 2 * x) * envelope[i]
        sumL[i] += y * l
        sumR[i] += y * r
        phase = (phase + step) | 0
      }
    }
    phases[first + u] += steps[u] * n
  }
}

// FM Bell and FM Tine: one sine bends the phase of another.
function addBells(
  n: number,
  phases: Float64Array,
  first: number,
  copies: number,
  ratio: number,
  depth: number,
  decay: number,
) {
  for (let u = 0; u < copies; u++) {
    const step = toTurns(steps[u]),
      otherStep = toTurns(steps[u] * ratio),
      l = gainL[u],
      r = gainR[u]
    let phase = toTurns(phases[first + u]),
      other = toTurns(phases[first + u] * ratio),
      bend = depth / tau
    for (let i = 0; i < n; i++) {
      const x = phase * (1 / turn) + bend * fastSine(other * (1 / turn))
      const y = fastSine(x - Math.round(x)) * envelope[i]
      sumL[i] += y * l
      sumR[i] += y * r
      phase = (phase + step) | 0
      other = (other + otherStep) | 0
      bend *= decay
    }
    phases[first + u] += steps[u] * n
  }
}

// All other sources. FM and Breath have loops of their own, the rest go one
// frame and one unison copy at a time.
function addFrames(
  n: number,
  v: Voice,
  o: number,
  osc: Osc,
  position: number,
  warp: number,
  rate: number,
) {
  const id = osc.wave,
    first = o * 8,
    start = v.age / rate,
    root = v.note + osc.tune
  const recording =
    id === pianoWave
      ? ((v.hammers ??= [])[o] ??= new Hammer(root))
      : id === celloWave
        ? ((v.bows ??= [])[o] ??= new Bow(root))
        : undefined
  const L = id === guitarWave ? stringsL : sumL,
    R = id === guitarWave ? stringsR : sumR
  const pick =
    id === guitarWave ? ((v.picks ??= [])[o] ??= new Pick(root, v.stroke + o, v.velocity)) : undefined
  // Exponential decays shrink by the same factor on each frame.
  let strike = strikeDecay(id, warp, start),
    string = stringDecay(id, warp, start),
    drop = id === 14 ? position * 4 * Math.exp(-start * (32 + warp * 95)) : 0
  const strikeStep = strikeDecay(id, warp, 1 / rate),
    stringStep = stringDecay(id, warp, 1 / rate),
    dropStep = drop && Math.exp(-(32 + warp * 95) / rate)
  if (id === 8 || id === 12) {
    const depth = id === 8 ? 0.13 + position * 4.6 : 0.09 + position * 3.7 * v.velocity
    return addBells(n, v.phases, first, osc.voices, id === 8 ? 3.51 : 2, depth * strike, strikeStep)
  }
  if (id === 13) {
    // Breath is its bank, and air that is new for every copy.
    const bank = banks[id]
    if (bank) addTable(n, v.phases, first, osc.voices, bank, 1024, position, warp * 0.064)
    let { seed } = v
    for (let i = 0; i < n; i++) {
      const level = ((position * (0.23 + strike)) / 2147483648) * envelope[i]
      for (let u = 0; u < osc.voices; u++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0
        sumL[i] += seed * level * gainL[u]
        sumR[i] += seed * level * gainR[u]
      }
      strike *= strikeStep
    }
    v.seed = seed
    return
  }
  for (let i = 0; i < n; i++) {
    for (let u = 0; u < osc.voices; u++) {
      const k = first + u,
        phase = v.phases[k],
        step = steps[u] * (1 + drop)
      let y = 0
      if (recording) y = recording.read(u, phase - u * unisonOffset - o * 0.29, v.velocity, position, warp)
      else if (pick) y = pick.read(u, phase - u * unisonOffset - o * 0.29, start + i / rate, position, warp)
      else if (id === noiseWave)
        y = ((v.noise ??= [])[k] ??= new Noise(v.seed + v.stroke * 7919 + k * 104729)).read(position, warp)
      else if (id < sineWave) y = oscillator(id, phase, position, warp, v, strike, string)
      else if (step < 0.5) y = basicWave(id, phase, position, warp, step)
      y *= envelope[i]
      L[i] += y * gainL[u]
      R[i] += y * gainR[u]
      v.phases[k] = phase + step
    }
    strike *= strikeStep
    string *= stringStep
    drop *= dropStep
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
    this.left.reset()
    this.right.reset()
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
  // Resolve parameters once every chunkFrames, independently of UI refresh.
  control(p: Patch, track: Track, beat: number, rate: number, bend: number, mod: number, tilt = 0) {
    if (this.monoPatch) this.monoPatch = p
    if (this.monoPatch && (!p.mode || p.mode === 'Poly')) {
      this.held.length = 0
      this.monoPatch = undefined
      this.lastPitch = 0
    }
    this.modulation.update(p.lfos, beat, chunkFrames / rate)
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
  // Write a voice's level for the next n frames. Returns how many of them it
  // still sounds, which is fewer once its release ends.
  private shape(v: Voice, n: number, rate: number) {
    const { attack, decay, sustain, release } = this
    let { stage, progress, level } = v
    let i = 0
    // A held note stays level.
    if (stage === 2 && v.age + n <= v.gate) {
      v.level = sustain
      v.progress = Math.min(1, progress + (2 / rate) * n)
      for (; i < n; i++) envelope[i] = sustain
      return n
    }
    for (; i < n; i++) {
      if (v.age + i >= v.gate && stage !== 3) {
        v.release = level
        stage = 3
        progress = 0
      }
      if (stage === 0) {
        level = progress
        progress += 1 / attack
        if (progress >= 1) {
          progress = 0
          stage = 1
        }
      } else if (stage === 1) {
        level = sustain + (1 - sustain) * (1 - progress) ** 2
        progress += 1 / decay
        if (progress >= 1) {
          progress = 0
          stage = 2
        }
      } else if (stage === 2) {
        level = sustain
        progress = Math.min(1, progress + 2 / rate)
      } else {
        level = v.release * (1 - progress) ** 2
        progress += v.fade ? 1 / (rate * 0.003) : 1 / release
        if (progress >= 1 || level < 0.00001) break
      }
      envelope[i] = level
    }
    v.stage = stage
    v.progress = progress
    v.level = level
    return i
  }
  // Nothing sounds until the next note. The controls have to keep moving, as
  // that note starts from wherever they are.
  get idle() {
    return !this.voices.length && this.ampTail <= 0 && this.left.still && this.right.still
  }
  // Fill L and R with the next n frames, at most one chunk. The caller makes
  // sure that no note starts and no control moves in between.
  render(L: Float64Array, R: Float64Array, n: number, p: Patch, rate: number) {
    if (this.idle) {
      for (let i = 0; i < n; i++) L[i] = R[i] = 0
      return
    }
    for (let i = 0; i < n; i++) sumL[i] = sumR[i] = stringsL[i] = stringsR[i] = 0
    for (let j = this.voices.length - 1; j >= 0; j--) {
      const v = this.voices[j]
      const count = this.shape(v, n, rate)
      if (count < n) this.voices.splice(j, 1)
      const amp = v.velocity * 0.23 * v.expression.gain,
        panL = 1 - Math.max(0, v.expression.pan),
        panR = 1 + Math.min(0, v.expression.pan)
      for (let o = 0; o < 2; o++) {
        const osc = p.oscs[o]
        if (!osc.on) continue
        const id = osc.wave,
          first = o * 8,
          copies = id === jpWave ? 7 : osc.voices,
          position = this.positions[o],
          warp = this.warp[o]
        for (let u = 0; u < copies; u++) {
          const pan = this.pan[first + u]
          // Position sets the level of the six saws around the central one.
          const gain = amp * this.levels[o] * (id === jpWave && u !== 3 ? position : 1)
          steps[u] = this.increment[first + u] * v.pitch
          // Whole-number phases would turn a NaN into 0. Pass it on, so that the engine recovers.
          sumL[0] += 0 * (steps[u] + warp)
          gainL[u] = gain * (1 - pan) * panL
          gainR[u] = gain * (1 + pan) * panR
        }
        if (id === jpWave) addSaws(count, v.phases, first, copies)
        else if (id >= padWave) {
          const table = this.tables[id - padWave]
          if (table) addTable(count, v.phases, first, copies, table, padSize, position, warp)
        } else if (isPlain(id)) {
          // Silent without its bank, like wave(). Building one here would hold up the audio.
          const bank = banks[id]
          if (bank) addTable(count, v.phases, first, copies, bank, 1024, position, warp)
        } else addFrames(count, v, o, osc, position, warp, rate)
      }
      v.age += count
    }
    for (let i = 0; i < n; i++) {
      // Drain the cabinet after a release or source change, then idle it.
      if (stringsL[i] || stringsR[i]) this.ampTail = rate * 0.12
      if (this.ampTail <= 0) continue
      this.ampTail--
      const amp = this.amps[0].run(stringsL[i])
      this.ampTrace[this.ampHead] = amp
      this.ampHead = (this.ampHead + 1) % this.ampTrace.length
      sumL[i] += amp
      sumR[i] += this.amps[1].run(stringsR[i])
    }
    const { on, type } = p.filter
    if (on) {
      this.left.process(sumL, n, this.drive, this.g, this.k, this.coefficient, type)
      this.right.process(sumR, n, this.drive, this.g, this.k, this.coefficient, type)
    } else {
      this.left.reset()
      this.right.reset()
    }
    for (let i = 0; i < n; i++) {
      const l = sumL[i],
        r = sumR[i]
      L[i] = (on ? l / (1 + Math.abs(l)) : l) * this.volL
      R[i] = (on ? r / (1 + Math.abs(r)) : r) * this.volR
    }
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
