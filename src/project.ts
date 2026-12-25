import { arpOrders, arpRates } from './arp.ts'
import { isClip } from './drums.ts'
import {
  chorusModes,
  divisions,
  driveModes,
  filterTypes,
  glitchModes,
  patterns,
  maxBars,
  sampleIds,
  shapes,
  synthCount,
  trackCount,
  voiceModes,
  type Song,
} from './model.ts'
import { destinations, lfoShapes, type ModSource } from './modulation.ts'
import { punchNames } from './pads.ts'
import { padWave } from './wavetable.ts'

// .rift v1 = RIFT, uint32 version and UTF-8 manifest length, JSON, then
// 48 kHz mono float32 clips in manifest order. All numbers are little endian.
// Built-ins use their stable IDs. Pads that share audio store it only once.
type Project = { song: Song; clips: Record<number, Float32Array> }
type AudioEntry = { ids: number[]; frames: number }
const headerSize = 12
const maxManifest = 32 * 1024 * 1024
const maxFrames = 48000 * 60
const padCount = trackCount - synthCount

function check(valid: unknown): asserts valid {
  if (!valid) throw Error('Incomplete or damaged Rift project')
}
const range = (v: number, lo = 0, hi = 1) => Number.isFinite(v) && lo <= v && v <= hi
const integer = (v: number, lo: number, hi: number) => Number.isInteger(v) && range(v, lo, hi)
const index = (v: number, list: readonly unknown[]) => integer(v, 0, list.length - 1)
const flags = (...values: boolean[]) => values.every((v) => typeof v === 'boolean')
const units = (...values: number[]) => values.every((v) => range(v))
const name = (v: string) => typeof v === 'string' && v.length <= 256
const list = (v: unknown[], min: number, max = min) => Array.isArray(v) && range(v.length, min, max)
function routing(source: ModSource) {
  check(flags(source.on) && list(source.routes, 0, destinations.length))
  for (const { slot, amount } of source.routes) check(index(slot, destinations) && range(amount, -1))
}

// A shared file crosses a trust boundary. Check the shapes, indices, and
// loop bounds the audio thread and export workers rely on before loading it.
function validate(song: Song) {
  check(name(song.name) && range(song.bpm, 50, 220) && range(song.swing, 0, 0.65) && range(song.volume))
  check(flags(song.chain) && index(song.pattern, patterns) && list(song.patterns, patterns.length))
  if (song.order !== undefined) {
    check(list(song.order, 1, maxBars) && song.order.every((n) => index(n, patterns)))
    check(!song.chain || song.pattern === song.order[0])
  }
  check(list(song.pads, 4) && new Set(song.pads).size === 4 && song.pads.every((i) => index(i, punchNames)))
  check(list(song.parts, synthCount) && list(song.tracks, trackCount))
  for (const part of song.parts) {
    const { oscs, filter, env, lfos, mode, glide } = part
    check(name(part.name) && list(oscs, 2) && list(lfos, 2))
    check((mode === undefined || voiceModes.includes(mode)) && range(glide ?? 0))
    for (const o of oscs) {
      check(flags(o.on) && (index(o.wave, shapes) || integer(o.wave, padWave, padWave + padCount - 1)))
      check(units(o.level, o.detune, o.warp, o.position) && range(o.tune, -24, 24) && integer(o.voices, 1, 8))
    }
    check(flags(filter.on) && index(filter.type, filterTypes) && range(filter.cutoff, 20, 20000))
    check(units(filter.drive, filter.resonance, env.sustain) && range(filter.env, -1))
    check([env.attack, env.decay, env.release].every((v) => range(v, 0, 8)))
    for (const l of lfos) {
      routing(l)
      check(index(l.shape, lfoShapes) && index(l.rate, divisions) && Number.isFinite(l.seed))
      check(units(l.phase, l.depth, l.smooth) && list(l.steps, 1, 16) && l.steps.every((v) => range(v, -1)))
    }
  }
  for (const [i, t] of song.tracks.entries()) {
    check(name(t.name) && flags(t.chromatic, t.reverse, t.mute, t.solo))
    check(
      i < synthCount
        ? t.sample === -1
        : sampleIds.includes(t.sample) || (Number.isInteger(t.sample) && isClip(t.sample)),
    )
    check(units(t.trim, t.end, t.volume) && t.trim < t.end && range(t.pan, -1) && range(t.tune, -24, 24))
    routing(t.aftertouch)
    const { arp, rack } = t
    check(flags(arp.on, arp.latch, arp.retrigger) && index(arp.order, arpOrders) && index(arp.rate, arpRates))
    check(
      integer(arp.octaves, 1, 4) &&
        range(arp.gate, 0.05) &&
        list(arp.rhythm, 16) &&
        arp.rhythm.every((v) => integer(v, 0, 2)),
    )
    check(flags(rack.bypass) && list(rack.fx, 5) && list(rack.fxOrder, 5))
    check(new Set(rack.fxOrder).size === 5 && rack.fxOrder.every((v) => index(v, rack.fx)))
    check(
      chorusModes.includes(rack.chorusMode ?? 'Classic') && driveModes.includes(rack.driveMode ?? 'Classic'),
    )
    check(glitchModes.includes(rack.glitchMode ?? 'Remix'))
    if (rack.gateSteps !== undefined) check(list(rack.gateSteps, 16) && rack.gateSteps.every((v) => range(v)))
    rack.fx.forEach(({ on, mix, a, b }, slot) => {
      check(flags(on) && units(mix, b) && (slot === 2 || slot === 4 ? index(a, divisions) : range(a)))
    })
  }
  for (const rows of song.patterns) {
    check(list(rows, trackCount))
    for (const row of rows) {
      check(list(row, 16))
      for (const step of row) {
        if (step === null) continue
        check(list(step.notes, 1, 6) && step.notes.every((v) => integer(v, 0, 127)))
        check(range(step.gate, 0.0625, 16) && integer(step.repeats, 1, 4) && range(step.bend, -24, 24))
        check(units(step.velocity, step.bendStart, step.chance) && flags(step.sampleKeys ?? false))
        if (step.aftertouch === undefined) continue
        check(list(step.aftertouch, 0, 6))
        for (const curve of step.aftertouch) {
          if (curve === null) continue
          check(list(curve, 0, 1024))
          curve.forEach((p, i) => check(list(p, 2) && units(...p) && (!i || p[0] >= curve[i - 1][0])))
        }
      }
    }
  }
  if (song.punches !== undefined) {
    check(list(song.punches, patterns.length))
    for (const lane of song.punches) {
      check(list(lane, 0, 8192))
      lane.forEach((p, i) => {
        check(range(p.at, i ? lane[i - 1].at : 0, 16) && integer(p.index, -1, punchNames.length - 1))
        check(range(p.x, -1) && range(p.y, -1) && range(p.mix) && flags(p.press ?? false))
      })
    }
  }
}

function clipIds(song: Song) {
  return new Set(song.tracks.map((t) => t.sample).filter(isClip))
}
function validateClip(data: Float32Array) {
  check(data && range(data.length, 1, maxFrames))
  for (let i = 0; i < data.length; i++) check(range(data[i], -16, 16))
}
export function projectFile({ song, clips }: Project) {
  validate(song)
  const audio = new Map<Float32Array, AudioEntry>()
  for (const id of clipIds(song)) {
    const data = clips[id]
    if (!audio.has(data)) {
      validateClip(data)
      audio.set(data, { ids: [], frames: data.length })
    }
    audio.get(data)!.ids.push(id)
  }
  const json = new TextEncoder().encode(JSON.stringify({ song, audio: [...audio.values()] }))
  check(json.length <= maxManifest)
  const header = new DataView(new ArrayBuffer(headerSize))
  header.setUint32(0, 0x52494654) // RIFT
  header.setUint32(4, 1, true)
  header.setUint32(8, json.length, true)
  const filename = song.name.replace(/[^\p{L}\p{N} _()-]/gu, '_').trim() || 'Project'
  return new File(
    [header, json, ...(audio.keys() as Iterable<Float32Array<ArrayBuffer>>)],
    filename + '.rift',
    {
      type: 'application/octet-stream',
    },
  )
}

export async function readProject(file: Blob): Promise<Project> {
  const header = new DataView(await file.slice(0, headerSize).arrayBuffer())
  if (header.byteLength !== headerSize || header.getUint32(0) !== 0x52494654)
    throw Error('Choose a .rift project file')
  if (header.getUint32(4, true) !== 1) throw Error('This project needs a different version of Rift')
  const size = header.getUint32(8, true)
  let offset = headerSize + size
  check(size <= maxManifest && offset <= file.size)
  const json = await file.slice(headerSize, offset).text()
  try {
    const { song, audio }: { song: Song; audio: AudioEntry[] } = JSON.parse(json)
    validate(song)
    const ids = clipIds(song)
    const clips: Project['clips'] = {}
    check(list(audio, 0, padCount))
    for (const entry of audio) {
      check(integer(entry.frames, 1, maxFrames) && list(entry.ids, 1, padCount))
      const end = offset + entry.frames * 4
      check(end <= file.size)
      const data = new Float32Array(await file.slice(offset, end).arrayBuffer())
      validateClip(data)
      for (const id of entry.ids) {
        check(ids.delete(id))
        clips[id] = data
      }
      offset = end
    }
    check(!ids.size && offset === file.size)
    return { song, clips }
  } catch {
    throw Error('Incomplete or damaged Rift project')
  }
}
