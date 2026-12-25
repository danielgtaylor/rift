import { wavHeader, wavHeaderSize } from './wav.ts'

// Pad previews and saved pads use the same mono signal. Live mix stays stereo.
export function padSamples(buffer: AudioBuffer) {
  if (buffer.duration > 60) throw Error('Please load a clip of 60 seconds or less.')
  const mono = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < data.length; i++) mono[i] += data[i] / buffer.numberOfChannels
  }
  return mono
}

// Both preview sources are 16-bit PCM written by our WAV encoder. Use the
// emitted frame count, even before a mobile browser loads media metadata.
export function previewDuration(wav: Blob, rate: number, channels: 1 | 2) {
  return (wav.size - wavHeaderSize) / (Int16Array.BYTES_PER_ELEMENT * channels * rate)
}

export function previewTime(time: number, duration: number) {
  if (duration < 1) return Math.round(time * 1000) + ' ms'
  if (duration < 60) return time.toFixed(2) + ' s'
  const tenths = Math.round(time * 10)
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0')
}

// Keep a few milliseconds before the first audible frame, even on a soft attack.
// The worklet feeds this a stereo pair at a time without allocating as it waits.
export class Onset {
  private prior: Int16Array
  private cursor = 0
  private count = 0
  constructor(rate: number) {
    this.prior = new Int16Array(2 * Math.round(rate * 0.02))
  }
  listen(left: number, right: number, output: Int16Array) {
    const ring = this.prior
    if (Math.max(Math.abs(left), Math.abs(right)) >= 0.001) {
      for (let i = 0; i < this.count; i++)
        output[i] = ring[(this.cursor + ring.length - this.count + i) % ring.length]
      return this.count
    }
    ring[this.cursor++] = Math.round(left * 32767)
    ring[this.cursor++] = Math.round(right * 32767)
    this.cursor %= ring.length
    this.count = Math.min(ring.length, this.count + 2)
    return -1
  }
}

// Suggest playback handles only. Keep the complete recording for Reset trim.
export function suggestTrim(data: Float32Array, rate: number) {
  let peak = 0
  for (const v of data) peak = Math.max(peak, Math.abs(v))
  if (peak < 0.0001) return
  const floor = Math.max(0.00005, peak * 0.002)
  let lo = 0,
    hi = data.length
  while (lo < hi && Math.abs(data[lo]) < floor) lo++
  while (hi > lo && Math.abs(data[hi - 1]) < floor) hi--
  lo = Math.max(0, lo - Math.round(rate * 0.006))
  hi = Math.min(data.length, hi + Math.round(rate * 0.06))
  if (lo + data.length - hi < rate * 0.01) return
  return { trim: lo / data.length, end: hi / data.length }
}

export function sampleWav(data: Float32Array, rate: number, trim = 0, end = 1, reverse = false) {
  const from = Math.floor(trim * data.length + 1e-7)
  const to = Math.ceil(end * data.length - 1e-7)
  const pcm = new Int16Array(to - from)
  for (let i = 0; i < pcm.length; i++) {
    const x = data[reverse ? to - 1 - i : from + i]
    pcm[i] = Math.round(Math.max(-1, Math.min(1, x)) * 32767)
  }
  return new Blob([wavHeader(pcm.byteLength, rate, 16, 1), pcm], { type: 'audio/wav' })
}
