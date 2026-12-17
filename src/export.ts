import { zipSync } from 'fflate'
import { Engine } from './engine.ts'
import { renderMidi } from './midi.ts'
import { defaultVolume, patterns, type Song } from './model.ts'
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

function renderAudio(song: Song, samples: Float32Array[], rate: number, tracks: boolean) {
  // The speaker level never affects offline rendering. Capture all buses in
  // one pass, so the mix and stems share notes, timing and effect history.
  const engine = new Engine({ ...song, volume: defaultVolume }, rate, { samples })
  const frames = Math.round(((rate * 240) / song.bpm) * (song.chain ? 4 : 1))
  const seam = Math.round(rate * 0.004)
  const left = new Float32Array(128)
  const right = new Float32Array(128)
  const stems = tracks ? song.tracks.map(() => new Float32Array(256)) : undefined
  const blocks = [new Float32Array(256), ...(stems ?? [])]
  const audio = blocks.map(() => new Float32Array((frames + seam) * 2))
  engine.start()
  // Warm up the delay and reverb for a loop, keeping the last 4 ms as a lead-in.
  for (let i = -frames; i < frames; i += left.length) {
    const start = Math.max(0, -i - seam)
    const end = Math.min(left.length, frames - i)
    engine.render(left, right, start < end ? stems : undefined)
    if (start >= end) continue
    for (let j = start; j < end; j++) {
      blocks[0][2 * j] = left[j]
      blocks[0][2 * j + 1] = right[j]
    }
    for (let t = 0; t < blocks.length; t++)
      audio[t].set(blocks[t].subarray(start * 2, end * 2), (i + start + seam) * 2)
  }
  return audio.map((data) => {
    // Blend the end into the lead-in without softening the first transient.
    for (let i = 0; i < seam * 2; i++) {
      const end = 2 * frames + i
      data[end] += (data[i] - data[end]) * ((Math.floor(i / 2) + 1) / seam)
    }
    return data.subarray(seam * 2)
  })
}

export function renderLoop(song: Song, samples: Float32Array[], rate: number) {
  return wav(renderAudio(song, samples, rate, false)[0], rate, 16).buffer
}

function safeName(name: string) {
  return (
    name
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
      .trim()
      .replace(/^[. ]+|[. ]+$/g, '') || 'Rift'
  )
}

export function exportFile(source: Song, samples: Float32Array[], rate: number, kind: ExportKind) {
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
  const range = song.chain ? 'Chain' : 'Pattern ' + patterns[song.pattern]
  const base = safeName(song.name) + ' - ' + range + ' - ' + song.bpm + ' BPM'
  if (kind === 'midi') return { name: base + '.mid', type: 'audio/midi', bytes: renderMidi(song) }
  if (kind === 'mix')
    return { name: base + '.wav', type: 'audio/wav', bytes: new Uint8Array(renderLoop(song, samples, rate)) }

  const [mix, ...stems] = renderAudio(song, samples, rate, true)
  // Leave headroom, with a single gain across tracks to preserve mixer balance.
  let peak = 2
  for (const stem of stems) for (let i = 0; i < stem.length; i++) peak = Math.max(peak, Math.abs(stem[i]))
  const trackName = (i: number) => '0' + (i + 1) + ' ' + safeName(song.tracks[i].name)
  if (typeof kind === 'number')
    return {
      name: base + ' - ' + trackName(kind) + '.wav',
      type: 'audio/wav',
      bytes: wav(stems[kind], rate, 24, 1 / peak),
    }

  const files: Record<string, Uint8Array> = {}
  if (kind === 'all') {
    files[base + '.wav'] = wav(mix, rate, 16)
    files[base + '.mid'] = renderMidi(song)
  }
  stems.forEach((stem, i) => {
    files['Tracks/' + trackName(i) + ' - ' + song.bpm + ' BPM.wav'] = wav(stem, rate, 24, 1 / peak)
  })
  const suffix = kind === 'all' ? ' - All.zip' : ' - Tracks.zip'
  return { name: base + suffix, type: 'application/zip', bytes: zipSync(files, { level: 1 }) }
}
