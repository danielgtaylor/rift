import { Zip, ZipDeflate } from 'fflate'
import { Engine } from './engine.ts'
import { tailSeconds, type Ending } from './arrange.ts'
import { renderMidi } from './midi.ts'
import { defaultVolume, patterns, patternOrder, loopTime, type Song } from './model.ts'
import { wavHeader } from './wav.ts'

export type ExportKind = 'mix' | 'tracks' | 'midi' | 'all' | number

function wav(pcm: Float32Array, rate: number, bits: 16 | 24, gain = 1) {
  const bytes = (pcm.length * bits) / 8
  const data = new Uint8Array(44 + bytes)
  data.set(new Uint8Array(wavHeader(bytes, rate, bits)))
  const view = new DataView(data.buffer)
  for (let i = 0; i < pcm.length; i++) {
    if (bits === 16) view.setInt16(44 + i * 2, Math.round(pcm[i] * 32767), true)
    else {
      const value = Math.round(pcm[i] * gain * 8388607)
      view.setUint16(44 + i * 3, value, true)
      data[46 + i * 3] = value >> 16
    }
  }
  return data
}

function renderAudio(
  song: Song,
  samples: Float32Array[],
  rate: number,
  kind: Exclude<ExportKind, 'midi'>,
  warmBars = patternOrder(song).length,
  ending: Ending = 'loop',
) {
  // The speaker level never affects offline rendering. Capture all buses in
  // one pass, so the mix and stems share notes, timing and effect history.
  const engine = new Engine({ ...song, volume: defaultVolume }, rate, { samples })
  const musicFrames = Math.round(rate * loopTime(patternOrder(song).length, song.bpm))
  const frames = musicFrames + rate * tailSeconds(ending)
  const seam = ending === 'loop' ? Math.round(rate * 0.004) : 0
  const left = new Float32Array(128)
  const right = new Float32Array(128)
  const warmup = ending === 'loop' ? Math.round(rate * loopTime(warmBars, song.bpm)) : 0
  const stems = kind !== 'mix' ? song.tracks.map(() => new Float32Array(256)) : undefined
  const blocks = [new Float32Array(256), ...(stems ?? [])]
  // Keep full-length audio only for the files requested. For a single stem,
  // meter its siblings as we go so that its gain matches a full ZIP export.
  let peak = 2
  const audio = blocks.map((_, i) => {
    const keep = i === 0 ? kind === 'mix' || kind === 'all' : typeof kind !== 'number' || i === kind + 1
    return new Float32Array(keep ? (frames + seam) * 2 : 0)
  })
  // A clean start has no warm-up to settle the speaker gain.
  if (!warmup) engine.primeGain()
  engine.start()
  // Warm up the delay and reverb for a loop, keeping the last 4 ms as a lead-in.
  let size = left.length
  for (let i = -warmup; i < frames; i += size) {
    // Split exactly at the last bar. A song must never trigger the first
    // downbeat again, even if it falls in the middle of a render block.
    if (i === musicFrames) engine.pause(true)
    size = Math.min(left.length, (i < musicFrames ? musicFrames : frames) - i)
    const start = Math.max(0, -i - seam)
    const end = size
    const buses = start < end ? stems : undefined
    if (size === left.length) engine.render(left, right, buses)
    else engine.render(left.subarray(0, size), right.subarray(0, size), buses)
    if (start >= end) continue
    for (let j = start; j < end; j++) {
      blocks[0][2 * j] = left[j]
      blocks[0][2 * j + 1] = right[j]
    }
    for (let t = 0; t < blocks.length; t++) {
      const block = blocks[t]
      if (t > 0) {
        for (let j = Math.max(start, -i) * 2; j < end * 2; j++) peak = Math.max(peak, Math.abs(block[j]))
      }
      if (audio[t].length) audio[t].set(block.subarray(start * 2, end * 2), (i + start + seam) * 2)
    }
  }
  // Loop back to the lead-in, or fade only the last half-second of the
  // release. Keep the same envelope on the mix and every stem.
  for (let t = 0; t < audio.length; t++) {
    const data = audio[t]
    if (!data.length) continue
    if (ending === 'song') {
      const fade = Math.round(rate / 2)
      for (let i = 0; i < fade * 2; i++) data[data.length - 1 - i] *= Math.floor(i / 2) / fade
      continue
    }
    for (let i = 0; i < seam * 2; i++) {
      const end = 2 * frames + i
      data[end] += (data[i] - data[end]) * ((Math.floor(i / 2) + 1) / seam)
    }
    audio[t] = data.subarray(seam * 2)
  }
  return { audio, peak }
}

export function renderLoop(song: Song, samples: Float32Array[], rate: number, warmBars?: number) {
  return wav(renderAudio(song, samples, rate, 'mix', warmBars).audio[0], rate, 16).buffer
}

export function safeName(name: string) {
  return (
    name
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
      .trim()
      .replace(/^[. ]+|[. ]+$/g, '') || 'Rift'
  )
}

export function exportFile(
  source: Song,
  samples: Float32Array[],
  rate: number,
  kind: ExportKind,
  repeats = 1,
  ending: Ending = 'loop',
) {
  // Roll each chance step once, including for the warm-up and the MIDI file.
  const song = {
    ...source,
    patterns: source.patterns.map((bar) =>
      bar.map((row) =>
        row.map((step) =>
          !step || step.chance === 1 ? step : Math.random() < step.chance ? { ...step, chance: 1 } : null,
        ),
      ),
    ),
  }
  const bars = patternOrder(song)
  if (repeats > 1) {
    song.order = Array.from({ length: repeats }, () => bars).flat()
    song.chain = true
  }
  const range =
    (source.chain ? 'Chain' : 'Pattern ' + patterns[source.pattern]) + (repeats > 1 ? ' x' + repeats : '')
  let base = safeName(song.name) + ' - ' + range + ' - ' + song.bpm + ' BPM'
  if (kind === 'midi') return { name: base + '.mid', type: 'audio/midi', bytes: renderMidi(song) }
  if (ending === 'song') base += ' - Song'
  const { audio, peak } = renderAudio(song, samples, rate, kind, bars.length, ending)
  if (kind === 'mix')
    return {
      name: base + '.wav',
      type: 'audio/wav',
      bytes: wav(audio[0], rate, 16),
    }

  const trackName = (i: number) => '0' + (i + 1) + ' ' + safeName(song.tracks[i].name)
  if (typeof kind === 'number')
    return {
      name: base + ' - ' + trackName(kind) + '.wav',
      type: 'audio/wav',
      bytes: wav(audio[kind + 1], rate, 24, 1 / peak),
    }

  // Compress one file at a time and release its floats before encoding the
  // next. A long chain should never hold eight WAVs plus eight float buses.
  const chunks: Uint8Array[] = []
  let total = 0
  const zip = new Zip((error, chunk) => {
    if (error) throw error
    total += chunk.length
    chunks.push(chunk)
  })
  function add(path: string, bytes: Uint8Array) {
    const entry = new ZipDeflate(path, { level: 1 })
    zip.add(entry)
    const size = 65536
    for (let i = 0; i < bytes.length; i += size)
      entry.push(bytes.subarray(i, i + size), i + size >= bytes.length)
  }
  if (kind === 'all') {
    add(base + '.wav', wav(audio[0], rate, 16))
    audio[0] = new Float32Array()
    add(base + '.mid', renderMidi(song))
  }
  for (let i = 0; i < song.tracks.length; i++) {
    add('Tracks/' + trackName(i) + ' - ' + song.bpm + ' BPM.wav', wav(audio[i + 1], rate, 24, 1 / peak))
    audio[i + 1] = new Float32Array()
  }
  zip.end()
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  const suffix = kind === 'all' ? ' - All.zip' : ' - Tracks.zip'
  return { name: base + suffix, type: 'application/zip', bytes }
}
