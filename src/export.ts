import { type Song } from './model.ts'
import { Engine } from './engine.ts'
export function renderLoop(song: Song, samples: Float32Array[], rate: number) {
  const engine = new Engine(song, rate)
  samples.forEach((s, i) => {
    if (s) engine.samples[i] = s
  })
  engine.start()
  const frames = Math.round(((rate * 240) / song.bpm) * (song.chain ? 4 : 1))
  const wav = new ArrayBuffer(44 + frames * 4),
    view = new DataView(wav)
  function str(i: number, s: string) {
    for (const c of s) view.setUint8(i++, c.charCodeAt(0))
  }
  str(0, 'RIFF')
  view.setUint32(4, 36 + frames * 4, true)
  str(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  str(36, 'data')
  view.setUint32(40, frames * 4, true)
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
