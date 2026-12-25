import { makeArp, type Arp } from './arp.ts'
import { arrangements, type Arrangement } from './arrangements.ts'
import { jpWave, basicShapes, isBasic, pulseWave, morphWave, noiseWave } from './basic.ts'
import { drumNames } from './drums.ts'
import { tones } from './tones.ts'
import { defaultPads } from './pads.ts'
import { initSound, instrument, patchNames } from './patches.ts'
import { lfo, type Lfo, type ModSource } from './modulation.ts'
export const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x))
export const colors = ['#47ead2', '#71c6ff', '#ff8279', '#ffb562', '#f3d76b', '#b597ff', '#f388c7']
export const shapes = [
  'Spectral Fold',
  'Super Saw',
  'Glass Harmonics',
  'Liquid FM',
  'Pulse Width',
  'Velvet Sine',
  'Acid Square',
  'Vocal Drift',
  'FM Bell',
  'Plucked String',
  'Drawbars',
  'Chip Pulse',
  'FM Tine',
  'Breath',
  'Sub Drop',
  'Steel String',
  'Formant Sweep',
  'Bit Triangle',
  'Amp Stack',
  'Shred FM',
  'Upright Piano',
  'Solo Cello',
  ...basicShapes,
  'JP Super Saw',
]
export { jpWave }
export const guitarWave = 18
export const pianoWave = 20
export const celloWave = 21
// Keep oscillator controls and modulation destinations in sync.
export function waveControls(id: number) {
  if (id === jpWave) return ['Mix', 'Width']
  if (id === pianoWave) return ['Tone', 'Felt']
  if (id === celloWave) return ['Tone', 'Bite']
  if (id === guitarWave) return ['Tone', 'Gain']
  if (id === noiseWave) return ['Color', 'Hold']
  if (id === pulseWave) return ['Width', 'Warp']
  if (id === morphWave) return ['Morph', 'Warp']
  return [isBasic(id) ? 'Phase' : 'Position', 'Warp']
}
export const filterTypes = [
  'Low Pass 12',
  'Low Pass 24',
  'High Pass',
  'Band Pass',
  'Notch',
  'JP Low Pass',
  'Acid 18',
  'Ladder 24',
]
export const voiceModes = ['Poly', 'Mono', 'Legato'] as const
export const chorusModes = ['Classic', 'Juno I', 'Juno II'] as const
export const divisions = ['2 bars', '1 bar', '1/2', '1/4', '1/8', '1/16', '1/32']
export const notes = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const noteName = (n: number) => notes[n % 12] + (Math.floor(n / 12) - 1)
export const sampleNames: Record<number, string> = {
  ...[
    'Kick',
    'Snare',
    'Hi-Hat',
    'Clap',
    'Perc',
    '808 Kick',
    'Rim',
    'Open Hat',
    'Snap',
    'Cowbell',
    'Dust Kick',
    'Break Snare',
    'Shaker',
    'Wood',
    'Conga',
    'Sub Drop',
    'Zap',
    'Noise',
    'Chord',
    'Laser',
  ],
  ...drumNames,
  ...tones,
}
export const sampleIds = Object.keys(sampleNames).map(Number)
export const sampleLabels = sampleIds.map((id) => sampleNames[id])
export const synthCount = 2
export const sampleRoot = 60 // C4 plays the pad at its current tuning.
export const defaultVolume = 0.78
export const trackCount = synthCount + 5
export const patterns = ['A', 'B', 'C', 'D']
export const pianoKeys = 'awsedftgyhujkolp;'
export const fxNames = ['Distortion', 'Chorus', 'Delay', 'Reverb', 'Glitch']
export const glitchModes = ['Remix', 'Shred', 'Arcade', 'Gate', 'Trance Gate', 'Pump'] as const
export type GlitchMode = (typeof glitchModes)[number]
export const patternIndex = (i: number) => (i >= patterns.length ? 0 : i)
export const pct = (n: number) => Math.round(n * 100) + '%'
export const seconds = (n: number) => (n < 1 ? Math.round(n * 1000) + ' ms' : n.toFixed(2) + ' s')
export const freqLabel = (v: number) => (v < 1000 ? Math.round(v) + ' Hz' : (v / 1000).toFixed(2) + ' kHz')
export const signed = (n: number) => (n > 0 ? '+' + n : String(n))
export const stepDuration = (bpm: number, swing: number, index: number) =>
  (15 / bpm) * (1 + (index % 2 ? -swing : swing))

export interface Osc {
  on: boolean
  wave: number
  position: number
  warp: number
  tune: number
  voices: number
  detune: number
  level: number
}
// Times are fractions of the shared note gate. Each chord tone has its own curve.
export type PressureCurve = [time: number, value: number][]
export interface Step {
  notes: number[]
  aftertouch?: (PressureCurve | null)[]
  // Older projects could mix one-shots and notes on a single pad.
  sampleKeys?: boolean
  velocity: number
  bend: number
  bendStart: number
  gate: number
  chance: number
  repeats: number
}
export type Pattern = (Step | null)[][]
export interface Track {
  arp: Arp
  rack: RackSettings
  aftertouch: ModSource
  name: string
  sample: number
  chromatic: boolean
  volume: number
  pan: number
  trim: number
  end: number
  tune: number
  reverse: boolean
  mute: boolean
  solo: boolean
}
export interface Effect {
  on: boolean
  mix: number
  a: number
  b: number
}

export interface Patch {
  mode?: (typeof voiceModes)[number]
  glide?: number
  name: string
  oscs: Osc[]
  filter: { on: boolean; type: number; cutoff: number; resonance: number; env: number; drive: number }
  env: { attack: number; decay: number; sustain: number; release: number }
  lfos: Lfo[]
}
export const driveModes = ['Classic', 'Fold', 'Growl'] as const
export interface RackSettings {
  fx: Effect[]
  bypass: boolean
  fxOrder: number[]
  chorusMode?: (typeof chorusModes)[number]
  gateSteps?: number[]
  glitchMode?: GlitchMode
  driveMode?: (typeof driveModes)[number]
}
// A complete pad state at a fractional step within a pattern. -1 releases the pad.
export interface PunchEvent {
  at: number
  index: number
  x: number
  y: number
  mix: number
  press?: boolean
}
export interface Song {
  name: string
  bpm: number
  swing: number
  volume: number
  pattern: number
  chain: boolean
  order?: number[]
  parts: Patch[]
  tracks: Track[]
  patterns: Pattern[]
  pads: number[]
  punches?: PunchEvent[][]
}
export const maxBars = 16
export function patternOrder(song: Song) {
  if (!song.chain) return [song.pattern]
  return song.order ?? patterns.map((_, i) => (song.pattern + i) % patterns.length)
}
export const loopTime = (bars: number, bpm: number) => (240 * bars) / bpm
export const durationLabel = (seconds: number) => Number(seconds.toFixed(2)) + ' s'
export function orderLabel(order: number[]) {
  const groups: string[] = []
  for (let i = 0; i < order.length;) {
    const start = i++
    while (order[i] === order[start]) i++
    groups.push(patterns[order[start]] + (i - start > 1 ? ' ×' + (i - start) : ''))
  }
  return groups.join(' → ')
}
export const emptyBar = (song: Song, i: number) =>
  !song.patterns[i].some((row) => row.some(Boolean)) && !song.punches?.[i]?.length

// Fit the current loop to the visible keys, including the high C.
export function keyboardOctave(song: Song, part: number, octaves = 1) {
  const bars = patternOrder(song).map((i) => song.patterns[i])
  const notes = bars.flatMap((bar) => bar[part].flatMap((cell) => cell?.notes ?? []))
  const score = (octave: number) => {
    const low = (octave + 1) * 12
    return notes.filter((n) => n >= low && n <= low + 12 * octaves).length
  }
  const home = part === 0 ? (octaves === 1 ? 4 : 3) : 2
  let best = home
  for (let octave = 0; octave <= 6; octave++) {
    const gain = score(octave) - score(best)
    if (gain > 0 || (gain === 0 && Math.abs(octave - home) < Math.abs(best - home))) best = octave
  }
  return best
}

export const makeStep = (note = sampleRoot, velocity = 0.86): Step => ({
  notes: [note],
  velocity,
  bend: 0,
  bendStart: 0.5,
  gate: 0.88,
  chance: 1,
  repeats: 1,
})
export const emptyPattern = (): Pattern => Array.from({ length: trackCount }, () => Array(16).fill(null))
function makeRack(): RackSettings {
  return {
    fxOrder: [0, 1, 2, 3, 4],
    bypass: false,
    glitchMode: 'Remix',
    fx: [0.43, 0.22, 3, 0.65, 5].map((a, i) => ({
      on: false,
      a,
      b: [0.54, 0.61, 0.41, 0.55, 0.65][i],
      mix: i === 4 ? 0.7 : 0.3,
    })),
  }
}
export const hasEffects = (rack: RackSettings) => !rack.bypass && rack.fx.some((f) => f.on)
// Init is an explicit reset. Browsing patches never changes a track's effects.
export function initPart(song: Song, part: number) {
  song.parts[part] = initSound()
  song.tracks[part].rack = makeRack()
  song.tracks[part].aftertouch = { on: true, routes: [] }
}
export const makeTrack = (sample: number): Track => ({
  arp: makeArp(),
  rack: makeRack(),
  aftertouch: { on: true, routes: [] },
  sample,
  chromatic: false,
  name: sample < 0 ? 'Synth' : sampleNames[sample],
  volume: sample < 0 ? 0.84 : 0.76,
  pan: 0,
  trim: 0,
  end: 1,
  tune: 0,
  reverse: false,
  mute: false,
  solo: false,
})
export const playsNotes = (track: Track, step?: Step) =>
  track.sample < 0 || (track.chromatic && step?.sampleKeys !== false)

// The new pad owns its rack and modulation. Mute, solo and the sequence
// belong to the destination lane, even when its playing mode changes.
export function copyPadSound(song: Song, from: number, to: number, sample: number, settings: boolean) {
  const source = song.tracks[from]
  const target = song.tracks[to]
  if (!settings) {
    target.sample = sample
    return
  }
  let name = source.name
  for (let n = 2; song.tracks.some((track) => track !== target && track.name === name); n++) {
    const suffix = ' ' + n
    name = source.name.slice(0, 20 - suffix.length).trimEnd() + suffix
  }
  song.tracks[to] = { ...structuredClone(source), name, sample, mute: target.mute, solo: target.solo }
}

export function setSampleMode(song: Song, slot: number, chromatic: boolean) {
  song.tracks[slot].chromatic = chromatic
  // Explicitly changing mode ends any legacy exceptions. Keep pitches and gates
  // so trying the pad as a one-shot is reversible even after saving.
  for (const rows of song.patterns) {
    for (const step of rows[slot]) if (step) delete step.sampleKeys
  }
}
export const audible = (s: Song, track: number) =>
  !s.tracks[track].mute && (!s.tracks.some((t) => t.solo) || s.tracks[track].solo)
// A gate is in sixteenth notes. Account for both halves of every swung beat.
export function gateSeconds(song: Song, start: number, gate: number) {
  const pairs = Math.floor(gate / 2)
  const rest = gate - pairs * 2
  return (
    (pairs * 30) / song.bpm +
    Math.min(1, rest) * stepDuration(song.bpm, song.swing, start) +
    Math.max(0, rest - 1) * stepDuration(song.bpm, song.swing, start + 1)
  )
}

// Invert gateSeconds for a live take. A swung pair is still an eighth note,
// but the first fractional step can land on either side of the swing.
export function gateSteps(song: Song, start: number, duration: number) {
  const pair = 30 / song.bpm
  const pairs = Math.floor(duration / pair)
  const remainder = duration - pairs * pair
  const first = stepDuration(song.bpm, song.swing, start)
  const fraction = remainder <= first ? remainder / first : 1 + (remainder - first) / (pair - first)
  return clamp(pairs * 2 + fraction, 0.0625, 16)
}

export const presets = arrangements

function playLine(row: Pattern[number], line: Arrangement['bars'][number][0]) {
  for (const [at, pitch, gate, velocity = 0.83, bend = 0, pressure = 0, repeats = 1] of line) {
    const notes = Array.isArray(pitch) ? [...pitch] : [pitch]
    const cell = { ...makeStep(notes[0], velocity), notes, gate, bend, repeats }
    if (pressure) {
      // Stagger the fingers of a chord. Each curve stays editable on its own.
      cell.aftertouch = notes.map((_, i) => [
        [0, 0.05 * pressure],
        [0.13 + i * 0.04, 0.32 * pressure],
        [0.27 + i * 0.04, 0.72 * pressure],
        [0.43 + i * 0.04, pressure],
        [0.63 + i * 0.03, 0.88 * pressure],
        [0.79 + i * 0.02, 0.58 * pressure],
        [0.93, 0.18 * pressure],
      ])
    }
    row[at] = cell
  }
}

function arrange([lead, bass, sample, drums]: Arrangement['bars'][number]) {
  const rows = emptyPattern()
  playLine(rows[0], lead)
  playLine(rows[1], bass)
  playLine(rows[6], sample)
  drums.forEach((lane, t) => {
    if (typeof lane !== 'string') {
      playLine(rows[t + 2], lane)
      return
    }
    const hits = lane.replaceAll(' ', '')
    for (let i = 0; i < hits.length; i++) {
      const c = hits[i]
      if (c === '.') continue
      const cell = makeStep(sampleRoot, c === 'X' ? 0.97 : c === 'g' ? 0.31 : i % 2 ? 0.59 : 0.74)
      if (c >= '2' && c <= '4') cell.repeats = Number(c)
      rows[t + 2][i] = cell
    }
  })
  return rows
}

function performance(p: Arrangement) {
  const lanes: PunchEvent[][] = patterns.map(() => [])
  for (const [bar, pad, start, end, from, to] of p.sweeps) {
    const lane = lanes[bar]
    const count = Math.max(2, Math.ceil((end - start) * 6))
    for (let k = 0; k <= count; k++) {
      const t = k / count
      const blend = t * t * (3 - 2 * t)
      const axis = (i: number) => from[i] + (to[i] - from[i]) * blend
      lane.push({
        at: start + (end - start) * t * 0.96,
        index: p.pads[pad - 1],
        press: k === 0,
        x: axis(0),
        y: axis(1),
        mix: axis(2),
      })
    }
    if (end < 16) lane.push({ at: end, index: -1, x: 0, y: 0, mix: 1 })
  }
  return lanes
}

// Start with Sunroof's playable instruments and a single looping, empty bar.
export function newBeat(saved: readonly string[] = []): Song {
  let name = 'New beat'
  for (let i = 2; saved.includes(name); i++) name = 'New beat ' + i
  return {
    ...preset(),
    name,
    chain: false,
    bpm: 120,
    swing: 0,
    patterns: patterns.map(emptyPattern),
    punches: patterns.map(() => []),
  }
}

export function preset(index = 0): Song {
  const p = presets[index]
  const [lead, bass, pad5, pad4 = []] = p.pressure
  const routes = [lead, bass, [], [], [], pad4, pad5]
  const fourthPadPitched = p.bars.some(([, , , kit]) => Array.isArray(kit[3]))
  const tracks = p.layers.map(([sound, volume, pan, ...inserts], i) => {
    const track =
      typeof sound === 'object'
        ? { ...makeTrack(sound.sample), ...sound }
        : makeTrack(typeof sound === 'string' ? -1 : sound)
    if (i < synthCount) track.name = i === 0 ? 'Lead' : 'Bass'
    track.chromatic = i === 6 || (i === 5 && fourthPadPitched)
    if (p.arp?.track === i) Object.assign(track.arp, p.arp.settings, { on: true })
    track.volume = volume
    track.pan = pan
    track.aftertouch.routes = routes[i].map(([slot, amount]) => ({ slot, amount }))
    const rack = track.rack
    // Put enabled inserts in score order. Disabled slots remain available for editing.
    const order = inserts.map((ins) => ins.slot)
    rack.fxOrder = [...order, ...rack.fxOrder.filter((slot) => !order.includes(slot))]
    for (const { slot, mix, a, b, mode, glitch, chorus } of inserts) {
      rack.fx[slot] = { on: true, mix, a, b }
      if (mode) rack.driveMode = mode
      if (glitch) rack.glitchMode = glitch
      if (chorus) rack.chorusMode = chorus
    }
    return track
  })
  return {
    name: p.name,
    bpm: p.bpm,
    swing: p.swing,
    volume: defaultVolume,
    pattern: 0,
    chain: true,
    parts: [instrument(patchNames.indexOf(p.layers[0][0])), instrument(patchNames.indexOf(p.layers[1][0]))],
    tracks,
    patterns: p.bars.map(arrange),
    pads: [...p.pads],
    punches: performance(p),
  }
}

type LegacySong = Omit<Song, 'parts'> &
  Pick<Patch, 'oscs' | 'filter' | 'env'> & {
    lfo: Omit<Lfo, 'seed' | 'routes' | 'steps'> & { target: number }
  }
export function upgradeSong(input: (Song | LegacySong) & Partial<RackSettings>): Song {
  if ('parts' in input) {
    // Flatten the former shared settings once. Every lane owns its knobs,
    // ordering, bypass and modulation, including after a project reload.
    const { fx, fxOrder, bypass, glitchMode, ...song } = input
    song.pads ??= [...defaultPads]
    song.tracks.forEach((track, slot) => {
      track.rack ??=
        fx && fxOrder
          ? {
              fx: fx.map((f) => ({ ...f })),
              fxOrder: [...fxOrder],
              bypass: !!bypass,
              glitchMode: glitchMode ?? (fx[4].on ? 'Gate' : 'Remix'),
            }
          : makeRack()
      track.arp ??= makeArp()
      track.arp.retrigger ??= false
      track.aftertouch ??= { on: true, routes: [] }
      if (track.chromatic !== undefined) return
      track.chromatic = false
      if (slot < synthCount) return
      const steps = input.patterns.flatMap((rows) => rows[slot])
      track.chromatic = steps.some((step) => step?.sampleKeys)
      for (const step of steps) {
        if (!step) continue
        // Unpitched hits used to contain an inaudible C3 placeholder.
        if (step.sampleKeys === undefined) step.notes = [sampleRoot]
        if (track.chromatic && !step.sampleKeys) step.sampleKeys = false
        else delete step.sampleKeys
      }
    })
    return song
  }
  const { oscs, env, filter, lfo: old, ...song } = input
  const first = { ...lfo([10, 0, 18, 19][old.target]), ...old }
  if (old.target === 1) first.routes.push({ slot: 5, amount: 1 })
  const lead = { name: 'Original', oscs, env, filter, lfos: [first, lfo(-1, 0.35, 3, 1, 2)] }
  const tracks = [
    { ...song.tracks[0], name: 'Lead' },
    { ...makeTrack(-1), name: 'Bass', volume: 0.57 },
    ...song.tracks.slice(1),
  ]
  const patterns = song.patterns.map((rows) => [
    ...rows.map((row) => row.map((cell) => cell && { ...cell, bend: 0, bendStart: 0.5 })),
  ])
  for (const pattern of patterns) pattern.splice(1, 0, Array(16).fill(null))
  return upgradeSong({ ...song, tracks, patterns, parts: [lead, instrument(patchNames.indexOf('Deep Sub'))] })
}
