import { wavHeader } from './wav.ts'
import { defaultVolume, type Song } from './model.ts'
import { Engine } from './engine.ts'
export function renderLoop(song: Song, samples: Float32Array[], rate: number) {
  // Loop export is independent of speaker level. Live mix still records
  // exactly what the player hears, including master volume moves.
  const engine = new Engine({ ...song, volume: defaultVolume }, rate)
  samples.forEach((s, i) => {
    if (s) engine.samples[i] = s
  })
  engine.start()
  const frames = Math.round(((rate * 240) / song.bpm) * (song.chain ? 4 : 1))
  const wav = new ArrayBuffer(44 + frames * 4)
  new Uint8Array(wav).set(new Uint8Array(wavHeader(frames * 4, rate)))
  const view = new DataView(wav)
  const left = new Float32Array(128),
    right = new Float32Array(128)
  const seam = Math.round(rate * 0.004),
    preL = new Float32Array(seam),
    preR = new Float32Array(seam)
  // Let the delay and reverb build up before capturing the loop.
  for (let i = -frames; i < frames; i += 128) {
    engine.render(left, right)
    for (let j = Math.max(0, -i - seam); j < 128 && i + j < frames; j++) {
      const sample = i + j
      if (sample < 0) {
        preL[sample + seam] = left[j]
        preR[sample + seam] = right[j]
        continue
      }
      // Blend into the actual lead-in to sample zero, preserving transients on beat one.
      const k = sample - frames + seam
      if (k >= 0) {
        const mix = (k + 1) / seam
        left[j] += (preL[k] - left[j]) * mix
        right[j] += (preR[k] - right[j]) * mix
      }
      const offset = 44 + sample * 4
      view.setInt16(offset, Math.round(left[j] * 32767), true)
      view.setInt16(offset + 2, Math.round(right[j] * 32767), true)
    }
  }
  return wav
}
