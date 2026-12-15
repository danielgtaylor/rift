import { arrangements, type Arrangement } from './arrangements.ts'
import { drumNames } from './drums.ts'
import { instrument } from './patches.ts'
import { lfo, type Lfo } from './modulation.ts'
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
]
export const guitarWave = 18
export const filterTypes = ['Low Pass 12', 'Low Pass 24', 'High Pass', 'Band Pass', 'Notch']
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
}
export const sampleIds = Object.keys(sampleNames).map(Number)
export const sampleLabels = sampleIds.map((id) => sampleNames[id])
export const synthCount = 2
export const sampleRoot = 60 // C4 plays the pad at its current tuning.
export const defaultVolume = 0.78
export const trackCount = synthCount + 5
export const patterns = ['A', 'B', 'C', 'D']
export const pianoKeys = 'awsedftgyhujkolp;'
export const punchNames = ['Stutter', 'Reverse', 'Crush', 'Tape Stop']
export const fxNames = ['Distortion', 'Chorus', 'Delay', 'Reverb', 'Glitch']
export const glitchModes = ['Remix', 'Shred', 'Arcade', 'Gate'] as const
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
export interface Step {
  notes: number[]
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
  name: string
  oscs: Osc[]
  filter: { on: boolean; type: number; cutoff: number; resonance: number; env: number; drive: number }
  env: { attack: number; decay: number; sustain: number; release: number }
  lfos: Lfo[]
}
export interface Song {
  name: string
  bpm: number
  swing: number
  volume: number
  pattern: number
  chain: boolean
  parts: Patch[]
  fx: Effect[]
  bypass: boolean
  tracks: Track[]
  patterns: Pattern[]
  fxOrder: number[]
  glitchMode?: GlitchMode
}
// Start a one-octave keyboard where it shows the most notes in the current loop.
// The high C also belongs to the visible range.
export function keyboardOctave(song: Song, part: number) {
  const bars = song.chain ? song.patterns : [song.patterns[song.pattern]]
  const notes = bars.flatMap((bar) => bar[part].flatMap((cell) => cell?.notes ?? []))
  const score = (octave: number) => {
    const low = (octave + 1) * 12
    return notes.filter((n) => n >= low && n <= low + 12).length
  }
  let best = part === 0 ? 4 : 2
  for (let octave = 0; octave <= 6; octave++) {
    if (score(octave) > score(best)) best = octave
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
export const makeTrack = (sample: number): Track => ({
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

type EventNote = [step: number, pitch: number | number[], length: number, bend?: number]
interface Groove {
  name: string
  type: string
  bpm: number
  kit: number
  swing: number
  lead: number
  bass: number
  melody: EventNote[]
  low: EventNote[]
  effects: number[]
}
const grooves: Groove[] = [
  {
    name: 'Neon Drift',
    type: 'Pluck',
    bpm: 118,
    kit: 0,
    swing: 0.08,
    lead: 0,
    bass: 12,
    melody: [
      [0, 60, 1.5],
      [3, 67, 0.7],
      [6, 72, 1.35],
      [8, 70, 1.5],
      [10, 67, 0.8],
      [13, 63, 0.55],
      [14, 67, 1.7, 5],
    ],
    low: [
      [0, 36, 3.5],
      [5, 36, 0.8],
      [7, 43, 1],
      [8, 32, 3],
      [12, 34, 3.5, 2],
    ],
    effects: [0, 0.24, 0.18, 0.25, 0],
  },
  {
    name: 'Velvet Haze',
    type: 'Strings',
    bpm: 82,
    kit: 2,
    swing: 0.2,
    lead: 1,
    bass: 16,
    melody: [
      [0, [57, 60, 64, 71], 7.6],
      [8, [53, 57, 60, 64], 7.8],
    ],
    low: [
      [0, 33, 2],
      [3, 40, 1],
      [6, 45, 1.5],
      [8, 29, 2],
      [11, 36, 1.25],
      [14, 31, 1.5],
    ],
    effects: [0, 0.41, 0.07, 0.36, 0],
  },
  {
    name: 'Chrome Teeth',
    type: 'Acid',
    bpm: 136,
    kit: 0,
    swing: 0,
    lead: 2,
    bass: 13,
    melody: [
      [1, 50, 0.32],
      [2, 62, 0.5],
      [4, 50, 2, 12],
      [7, 57, 0.32],
      [9, 50, 0.45],
      [10, 60, 0.7],
      [12, 53, 1.9, 4],
      [14, 65, 0.5],
      [15, 60, 0.38],
    ],
    low: [
      [0, 38, 1.7],
      [3, 38, 1.6],
      [6, 38, 1.6],
      [8, 36, 2.5],
      [11, 36, 0.6],
      [12, 34, 3.6],
    ],
    effects: [0.16, 0, 0.19, 0.07, 0],
  },
  {
    name: 'Glass Garden',
    type: 'Bells',
    bpm: 104,
    kit: 4,
    swing: 0.04,
    lead: 3,
    bass: 8,
    melody: [
      [0, 76, 2.2],
      [3, 71, 1.5],
      [5, 79, 2],
      [9, 74, 2.8],
      [14, 71, 1.6],
    ],
    low: [
      [0, 40, 3],
      [4, 47, 2],
      [6, 52, 1],
      [8, 36, 4],
      [12, 43, 1],
      [14, 47, 1],
    ],
    effects: [0, 0.09, 0.24, 0.4, 0],
  },
  {
    name: 'After Hours',
    type: 'Brass',
    bpm: 125,
    kit: 0,
    swing: 0.13,
    lead: 4,
    bass: 6,
    melody: [
      [0, 62, 2.85],
      [3, 69, 0.65],
      [5, 74, 2.6, -2],
      [8, 72, 3.8],
      [13, 65, 0.5],
      [14, 67, 1.7, 2],
    ],
    low: [
      [2, 38, 1.38],
      [6, 38, 1.5],
      [10, 36, 1.4],
      [14, 36, 1.45],
    ],
    effects: [0, 0.16, 0.18, 0.17, 0],
  },
  {
    name: 'Circuit Break',
    type: 'Chiptune',
    bpm: 154,
    kit: 3,
    swing: 0,
    lead: 5,
    bass: 14,
    melody: [
      [0, 65, 0.56],
      [1, 72, 0.6],
      [2, 77, 0.48],
      [3, 80, 0.7],
      [5, 75, 0.9],
      [6, 77, 1.8, -12],
      [8, 68, 0.38],
      [10, 72, 0.5],
      [11, 75, 0.41],
      [12, 80, 2.8, -5],
      [15, 72, 0.5],
    ],
    low: [
      [0, 29, 3],
      [4, 41, 1],
      [6, 29, 2],
      [8, 32, 1.5],
      [10, 32, 3],
      [14, 36, 1.6],
    ],
    effects: [0.1, 0, 0, 0.08, 0.6],
  },
  {
    name: 'Pocket Rocket',
    type: 'Funk',
    bpm: 97,
    kit: 1,
    swing: 0.26,
    lead: 9,
    bass: 6,
    melody: [
      [2, [57, 60, 64], 0.64],
      [5, [60, 64, 67], 1.35],
      [10, [55, 59, 62], 0.7],
      [13, [59, 62, 65], 1.5],
    ],
    low: [
      [0, 33, 1.25],
      [3, 33, 0.83],
      [5, 45, 0.6],
      [6, 33, 1.4],
      [9, 31, 2.1],
      [12, 43, 0.6],
      [14, 36, 1.1, -3],
    ],
    effects: [0, 0.13, 0, 0.1, 0],
  },
  {
    name: 'Lunar Choir',
    type: 'Ambient',
    bpm: 72,
    kit: 4,
    swing: 0,
    lead: 7,
    bass: 1,
    melody: [
      [0, [60, 67, 74], 15.8],
      [5, 79, 5.4],
      [12, 77, 3.4, -2],
    ],
    low: [
      [0, 36, 7.6],
      [8, 32, 7.6],
    ],
    effects: [0, 0.3, 0.22, 0.45, 0],
  },
  {
    name: 'Cedar Trail',
    type: 'Acoustic',
    bpm: 112,
    kit: 2,
    swing: 0.12,
    lead: 8,
    bass: 16,
    melody: [
      [0, 57, 2],
      [2, 64, 1.1],
      [3, 69, 2],
      [6, 72, 1.5],
      [8, 55, 1.9],
      [10, 62, 1],
      [11, 67, 1.9],
      [14, 71, 1.7],
    ],
    low: [
      [0, 33, 3],
      [5, 40, 2.4],
      [8, 31, 2.5],
      [13, 38, 2.4],
    ],
    effects: [0, 0, 0, 0.18, 0],
  },
  {
    name: 'Porch Light',
    type: 'Electric piano',
    bpm: 78,
    kit: 2,
    swing: 0.3,
    lead: 10,
    bass: 12,
    melody: [
      [0, [55, 59, 62, 66], 4.45],
      [6, [59, 62, 66], 1],
      [8, [52, 55, 59, 62], 4.6],
      [14, [57, 62, 66], 1.15],
    ],
    low: [
      [0, 31, 4.9],
      [6, 38, 1.25],
      [8, 28, 4.5],
      [13, 33, 2.6, 5],
    ],
    effects: [0, 0.29, 0, 0.16, 0],
  },
  {
    name: 'Koi Pond',
    type: 'Woodwind',
    bpm: 91,
    kit: 4,
    swing: 0.09,
    lead: 11,
    bass: 8,
    melody: [
      [0, 74, 3.5, -2],
      [4, 69, 1.6],
      [7, 67, 2],
      [9, 69, 4.4, 3],
      [14, 65, 1.45],
    ],
    low: [
      [0, 38, 3],
      [4, 45, 2],
      [7, 50, 1],
      [8, 41, 4.5],
      [13, 36, 2.3],
    ],
    effects: [0, 0.11, 0.21, 0.34, 0],
  },
  {
    name: 'Half Speed',
    type: 'Trap',
    bpm: 144,
    kit: 5,
    swing: 0.02,
    lead: 17,
    bass: 15,
    melody: [
      [0, 68, 1.9],
      [3, 75, 0.85],
      [6, 80, 0.35],
      [7, 79, 0.43],
      [10, 70, 2],
      [14, 75, 1.35],
    ],
    low: [
      [0, 32, 5],
      [6, 32, 2, 12],
      [8, 35, 3.9],
      [12, 39, 3.8, -7],
    ],
    effects: [0.07, 0, 0.07, 0.22, 0],
  },
]
const kits = [
  {
    sounds: [0, 1, 2, 3, 4],
    beats: ['x...x...x...x...', '....x.......x...', 'x.x.x.x.x.x.x.xx', '....x.......x...', '...x......x..x..'],
  },
  {
    sounds: [5, 6, 7, 8, 9],
    beats: ['x..x..x.x.....x.', '....x.......x..x', '..x...x...x...x.', '....x.......x...', '...x...x...x.x..'],
  },
  {
    sounds: [10, 11, 12, 13, 14],
    beats: ['x.....x...x.....', '....x.......x...', 'x.x.x.x.x.x.x.x.', '......x......x..', '...x.......x...x'],
  },
  {
    sounds: [0, 11, 12, 16, 19],
    beats: ['x.....x.x.x..x..', '....x..x....x..x', 'x.xxx.x.xxx.x.xx', '..x......x......', '...x..........x.'],
  },
  {
    sounds: [10, 6, 12, 13, 14],
    beats: ['x.........x.....', '........x.......', '..x...x.....x...', '.....x..........', '..............x.'],
  },
  {
    sounds: [0, 1, 2, 8, 7],
    beats: ['x.....x.....x...', '........x.......', 'x.x.x.xxx.x.x.xx', '........x.......', '...x.........x..'],
  },
]
export const presets: (Groove | Arrangement)[] = [...grooves, ...arrangements]
export const firstArrangement = grooves.length

function arrange(p: Arrangement) {
  return p.bars.map((bar) => {
    const rows = emptyPattern()
    ;[bar.lead, bar.bass].forEach((notes, t) => {
      for (const [k, pitch, gate, bend = 0, repeats = 1, expression] of notes) {
        rows[t][k] = {
          ...makeStep(pitch, k % 4 === 0 ? 0.98 : k % 2 === 0 ? 0.86 : 0.74),
          gate,
          bend,
          repeats,
          ...expression,
        }
      }
    })
    bar.drums.forEach((lane, t) => {
      for (let k = 0; k < lane.length; k++) {
        const mark = lane[k]
        if (mark === '.') continue
        const step = makeStep(sampleRoot, mark === 'X' ? 0.97 : mark === 'g' ? 0.35 : 0.73)
        if (mark >= '2' && mark <= '4') step.repeats = Number(mark)
        rows[t + synthCount][k] = step
      }
    })
    return rows
  })
}

function classic(p: Groove) {
  const kit = kits[p.kit]
  const seq = patterns.map((_, i) => {
    const rows = emptyPattern()
    ;[p.melody, p.low].forEach((events, t) =>
      events.forEach(([k, n, gate, bend = 0]) => {
        const shift = i === 1 && k >= 8 ? 5 : i === 2 ? -5 : i === 3 && k >= 6 ? 7 : 0
        const notes = (Array.isArray(n) ? n : [n]).map((v) => v + shift)
        rows[t][k] = { ...makeStep(notes[0], k % 4 === 0 ? 0.92 : 0.78), notes, gate, bend }
      }),
    )
    kit.beats.forEach((str, t) =>
      [...str].forEach((mark, k) => {
        if (mark === 'x')
          rows[t + synthCount][k] = makeStep(
            sampleRoot,
            t === 2 ? (k % 4 === 2 ? 0.8 : 0.46) : k % 4 === 0 ? 0.93 : 0.69,
          )
      }),
    )
    if (p.kit === 5) rows[4][14]!.repeats = 3
    if (i === 1) rows[6][15] = makeStep(sampleRoot, 0.58)
    if (i === 2) rows[2][12] = null
    if (i === 3) rows[3][14] = { ...makeStep(), repeats: 3 }
    return rows
  })
  const tracks = [-1, -1, ...kit.sounds].map(makeTrack)
  const mix = [0.69, 0.57, 0.67, 0.61, 0.48, 0.51, 0.49]
  tracks.forEach((track, i) => (track.volume = mix[i]))
  // Set levels for sparse acoustic arrangements and the higher-energy bass sounds.
  if (p.kit === 4) {
    tracks.slice(2).forEach((t) => (t.volume *= 0.72))
    tracks[0].volume = 0.89
    tracks[1].volume = 0.71
  }
  if (p.lead === 5 || p.lead === 17) {
    tracks[0].volume = 0.94
    tracks[1].volume = 0.4
  }
  if (p.lead === 2) {
    tracks[0].volume = 0.61
    tracks[1].volume = 0.48
  }
  if (p.lead === 9) tracks[0].volume = 0.87
  return { tracks, seq }
}

export function preset(index = 0): Song {
  const p = presets[index]
  const glitch = 'bars' in p ? p.glitch : undefined
  const { tracks, seq } =
    'bars' in p
      ? { tracks: [-1, -1, ...p.sounds].map((id, i) => ({ ...makeTrack(id), volume: p.mix[i] })), seq: arrange(p) }
      : classic(p)
  tracks[0].name = 'Lead'
  tracks[1].name = 'Bass'
  return {
    name: p.name,
    bpm: p.bpm,
    swing: p.swing,
    volume: defaultVolume,
    pattern: 0,
    chain: 'bars' in p,
    parts: [instrument(p.lead), instrument(p.bass)],
    fx: p.effects.map((mix, i) => ({
      on: mix > 0,
      mix: mix || (i === 4 ? 0.7 : 0.3),
      a: [0.43, 0.22, 3, 0.65, glitch?.rate ?? 5][i],
      b: [0.54, 0.61, 0.41, 0.55, glitch?.amount ?? 0.65][i],
    })),
    bypass: false,
    fxOrder: [0, 1, 2, 3, 4],
    glitchMode: glitch?.mode ?? 'Remix',
    tracks,
    patterns: seq,
  }
}

type LegacySong = Omit<Song, 'parts'> &
  Pick<Patch, 'oscs' | 'filter' | 'env'> & { lfo: Omit<Lfo, 'seed' | 'routes' | 'steps'> & { target: number } }
export function upgradeSong(input: Song | LegacySong): Song {
  // Preserve the sound of older projects that were using the original gate.
  input.glitchMode ??= input.fx[4].on ? 'Gate' : 'Remix'
  if ('parts' in input) {
    input.tracks.forEach((track, slot) => {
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
    return input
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
  return upgradeSong({ ...song, tracks, patterns, parts: [lead, instrument(12)] })
}
